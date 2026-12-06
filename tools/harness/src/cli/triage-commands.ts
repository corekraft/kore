import {
  decisionCharterMatcherOn,
  markerAuthorsOn,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { formatSender, senderFrom } from "../sender/index.js";
import {
  TriageError,
  githubTriagePorts,
  loopTriageOn,
  repositoryOf,
  runTriage,
  sessionPorts,
} from "../triage/index.js";
import {
  trustedIssueComments,
  type AuthorTrust,
} from "./marker-author-reads.js";
import { markerTrustOf } from "./poll-helpers.js";
import { triageRunHelp } from "./triage-help.js";

const FAILED = 1;
const OFF =
  "loop-triage is off, so this run reads no issue and changes nothing.\n";

async function trustedBodies(
  context: CommandContext,
  repo: string,
  issue: number,
  trust: AuthorTrust,
): Promise<string[]> {
  const read = await trustedIssueComments(context, repo, issue, trust);
  if ("error" in read) {
    throw new TriageError(
      `gh could not read the comments on issue #${issue}, so its reject notices cannot be read: ${read.error} Check the issue on GitHub, then rerun triage run.`,
    );
  }
  return read.value.map((comment) => comment.body);
}

async function triageRun(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  const root = await deps.root();
  if (!(await loopTriageOn(deps.fs, root))) {
    deps.stdout(
      json ? `${JSON.stringify({ flag: "off", issues: [] })}\n` : OFF,
    );
    return 0;
  }
  const sender = senderFrom(deps.env, "triage run");
  if ("error" in sender) {
    deps.stderr(`${sender.error}\n`);
    return FAILED;
  }
  const repo = await repositoryOf(deps.runner, root);
  const trust = await markerTrustOf(
    context,
    (await markerAuthorsOn(deps.fs, root)) === true,
  );
  if ("error" in trust) {
    deps.stderr(`${trust.error}\n`);
    return FAILED;
  }
  const github = githubTriagePorts(deps.runner, root, repo);
  const trusted = trust.value;
  const charterOn = await decisionCharterMatcherOn(deps.fs, root);
  const results = await runTriage(
    {
      ...github,
      ...(trusted === undefined
        ? {}
        : {
            comments: (issue: number) =>
              trustedBodies(context, repo, issue, trusted),
          }),
      ...sessionPorts(deps, root, () => github.repositoryLabels()),
    },
    formatSender(sender),
    { charterOn },
  );
  if (json) {
    deps.stdout(`${JSON.stringify({ issues: results })}\n`);
  } else if (results.length === 0) {
    deps.stdout("No open issue is labelled needs-triage.\n");
  } else {
    for (const { number, outcome, message } of results) {
      deps.stdout(`#${number} ${outcome}: ${message}\n`);
    }
  }
  return results.some((result) => result.outcome === "failed") ? FAILED : 0;
}

export const triageCommands: Record<string, Command> = {
  run: {
    summary:
      "label each needs-triage issue ready for an agent or for the owner, or comment why not, while the local overlay's loop-triage flag is on; an issue missing a shape or product label gets a reader session and stays pending, with no comment, until a later run reads its report",
    help: triageRunHelp,
    async run(context) {
      try {
        return await triageRun(context);
      } catch (error) {
        if (error instanceof TriageError || error instanceof FlagError) {
          context.deps.stderr(`${error.message}\n`);
          return FAILED;
        }
        throw error;
      }
    },
  },
};
