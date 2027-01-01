import {
  HostUpdateReadError,
  JUDGE_APP,
  MAIN_BRANCH,
  judgeRange,
  readCommitFacts,
  type CommitVerdict,
  type RangeVerdict,
} from "../host-update/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import { rollout } from "./host-rollout-command.js";

export { gatedSessionCommands } from "./session-spawn-gate.js";

const ACCEPTED = 0;
const HELD = 1;
const REFUSED = 2;

function refuse({ json, deps }: CommandContext, message: string): number {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return REFUSED;
}

function commitLine(commit: CommitVerdict): string {
  if (!commit.held) {
    return `accepted ${commit.sha}\n`;
  }
  return `held ${commit.sha}: ${commit.reasons.join("; ")}\n`;
}

export function acceptReport(verdict: RangeVerdict): string {
  const named = verdict.commits.filter((commit) => commit.apply || commit.held);
  const lines = [
    ...named.map(commitLine),
    ...verdict.reasons.map((reason) => `held: ${reason}\n`),
  ].join("");
  if (!verdict.accepted) {
    return `${lines}Host update held: ${verdict.held.length} commit(s) hold the range. The host applies nothing from this range, and no later commit releases it. A pending check or a failed read clears on a later run; any other hold needs a host run from a pushed commit of ${MAIN_BRANCH} at or after the held one, and no host run is possible now, because kore-vps expired.\n`;
  }
  if (named.length === 0) {
    return "No commit changes an apply path. Nothing to apply.\n";
  }
  return `${lines}Host update accepted: ${verdict.head ?? "none"} is the head the root apply may apply.\n`;
}

const acceptHelp: CommandHelp = {
  purpose:
    "Judges each commit of main since the applied commit against the accept rule of the host update decision, by every path it changes, and reports what the rule accepts or holds. Only files/ and templates/ of the base and neovim roles apply, and only docs/ is inert, less docs/decisions/ and docs/domains/. Any other path, a symlink, a submodule or a commit with two parents holds the commit. A commit with an apply path also needs the judge's merge into main and successful runs of check.yml check, check.yml scan and release.yaml release-gate, from the GitHub Actions app, for a push to main, on that commit. One held commit holds the whole range, and so does a missing --since. Each held commit is named with its reasons.",
  when: "Before the host update applies anything, or to see what the rule holds over the history of main.",
  whenNot:
    "To apply a change to the host. This command only reports the rule's verdict; it applies nothing.",
  flags: {
    since:
      "the applied commit; judge commits after it. Without it, the whole first-parent history of main is judged and the range is held, because no applied commit is known.",
    main: `the ref of main to read, origin/${MAIN_BRANCH} by default. The command fetches nothing; fetch first if the ref is stale.`,
    judge: `the login of the app that merges for the judge, ${JUDGE_APP} by default`,
  },
  examples: [
    {
      command: "harness host accept --since <applied>",
      shows:
        "each apply or held commit with its reasons, and whether the range is accepted",
    },
    {
      command: "harness host accept --json --since <applied>",
      shows: "the verdict as one JSON object with the head and every commit",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the range is accepted, or no commit changes an apply path",
    },
    {
      code: 1,
      meaning:
        "the range is held, by a commit or because no --since is given; each reason is listed",
    },
    {
      code: 2,
      meaning:
        "a usage error, a failed read, a shallow clone, or a first-parent history that does not run unbroken from --since to main: nothing is reported as accepted",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads git history and GitHub's read-only API; changes nothing and reaches no host",
  },
  seeAlso: [],
};

const accept: Command = {
  summary:
    "report what the host update accept rule accepts or holds over the history of main",
  options: {
    since: "string",
    main: "string",
    judge: "string",
  },
  help: acceptHelp,
  async run(context) {
    const { deps, options, json } = context;
    const main =
      typeof options["main"] === "string"
        ? options["main"]
        : `origin/${MAIN_BRANCH}`;
    const judge =
      typeof options["judge"] === "string" ? options["judge"] : JUDGE_APP;
    const since =
      typeof options["since"] === "string" ? options["since"] : undefined;
    let commits;
    try {
      commits = await readCommitFacts(
        deps.runner,
        await deps.root(),
        since === undefined ? { main } : { main, since },
      );
    } catch (error) {
      if (error instanceof HostUpdateReadError) {
        return refuse(context, error.message);
      }
      throw error;
    }
    const verdict = judgeRange({ applied: since, commits, judge });
    deps.stdout(json ? `${JSON.stringify(verdict)}\n` : acceptReport(verdict));
    return verdict.accepted ? ACCEPTED : HELD;
  },
};

export const hostCommands: Record<string, Command> = { accept, rollout };
