import {
  JudgeError,
  hasSentBack,
  approvedAfter,
  ignoredSendBackLine,
  readPr,
  recordSendBackEvent,
  requireJudge,
  sendBackBody,
  sendBackLabel,
  sentBackAt,
  trustOf,
  type JudgeTrust,
  type PrView,
  type SentBack,
  type Trail,
} from "../judge/index.js";
import {
  SEND_BACK_CATEGORIES,
  type SendBackCategory,
} from "../ledger/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { failed, openJudgeLedger, prNumber, repoOf } from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";
import { readTextOption } from "./text-option.js";
import { carryJson, carryLines, trailFor } from "./judge-verdict.js";

const SEND_BACK_USAGE =
  'Run `harness judge send-back <pr> [--json] --reason "<why>" --category <category> [--repo <owner/name>]`.';
const CATEGORY_LIST = SEND_BACK_CATEGORIES.join(", ");
function namedOf(context: CommandContext): string | undefined {
  const flag = context.options["repo"];
  return typeof flag === "string" ? flag : undefined;
}

function sendBackUsage(named: string | undefined): string {
  return named === undefined
    ? SEND_BACK_USAGE
    : `Run \`harness judge send-back <pr> [--json] --reason "<why>" --category <category> --repo ${named}\`.`;
}

function sendBackRerun(pr: number, named: string | undefined): string {
  return `harness judge send-back ${pr}${named === undefined ? "" : ` --repo ${named}`}`;
}

function categoryOf(
  value: string | boolean | undefined,
  usage: string,
): SendBackCategory {
  if (value === undefined || value === "" || value === true) {
    throw new JudgeError(
      `A send-back needs a --category. Use one of: ${CATEGORY_LIST}. ${usage}`,
    );
  }
  const found = SEND_BACK_CATEGORIES.find((c) => c === value);
  if (found === undefined) {
    throw new JudgeError(
      `"${value}" is not a send-back category. Use one of: ${CATEGORY_LIST}. ${usage}`,
    );
  }
  return found;
}

async function recordSendBack(
  context: CommandContext,
  ledger: Awaited<ReturnType<typeof openJudgeLedger>>,
  sent: SentBack,
  app: boolean,
): Promise<void> {
  if (app) {
    return;
  }
  await recordSendBackEvent(
    ledger,
    context.deps.clock,
    sent,
    `harness judge send-back ${sent.pr}`,
  );
}

async function reasonOf(
  context: CommandContext,
  pr: number,
  named: string | undefined,
): Promise<string> {
  const { deps } = context;
  const read = await readTextOption(
    {
      name: "reason",
      value: "<why>",
      noun: "reason",
      rerun: `\`${sendBackRerun(pr, named)}\``,
    },
    {
      inline: context.options["reason"],
      file: context.options["reason-file"],
    },
    { fs: deps.fs, cwd: deps.cwd },
  );
  if ("error" in read) {
    throw new JudgeError(read.error);
  }
  const reason = read.text.trim();
  if (reason === "") {
    throw new JudgeError(`A send-back needs a reason. ${sendBackUsage(named)}`);
  }
  return reason;
}

function postDue(
  view: PrView,
  reason: string,
  trail: Trail,
  trust: JudgeTrust,
): boolean {
  if (!hasSentBack(view, reason, trust)) {
    return true;
  }
  return approvedAfter(trail, view.headSha, sentBackAt(view, reason, trust));
}

async function postDueOf(
  deps: CommandContext["deps"],
  root: string,
  pr: number,
  due: {
    readonly view: PrView;
    readonly reason: string;
    readonly trail: Trail;
  },
): Promise<boolean> {
  const trust = await trustOf(deps.fs, root);
  const left = ignoredSendBackLine(due.view.comments, trust, pr);
  if (left !== undefined) {
    deps.stderr(`${left}\n`);
  }
  return postDue(due.view, due.reason, due.trail, trust);
}

function sentBackText(pr: number, repo: string, app: boolean): string {
  return app
    ? `PR #${pr} of ${repo}: sent back; the reason is on that PR and no send-back event is recorded\n`
    : `PR #${pr}: sent back with the reason on the queue\n`;
}

async function runSendBack(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const named = namedOf(context);
    const pr = prNumber(context.operand, sendBackUsage(named));
    const reason = await reasonOf(context, pr, named);
    const category = categoryOf(
      context.options["category"],
      sendBackUsage(named),
    );
    const root = await deps.root();
    const repo = await repoOf(context);
    const app = await appModeOf(context);
    const ledger = await openJudgeLedger(context);
    const view = await readPr(
      context,
      root,
      repo,
      pr,
      sendBackRerun(pr, named),
    );
    const trail = await trailFor(context, {
      root,
      repo,
      pr,
      rerun: sendBackRerun(pr, named),
    });
    await requireJudge(deps, "send back");
    if (await postDueOf(deps, root, pr, { view, reason, trail })) {
      const signed = signedBody(
        deps.env,
        "judge send-back",
        sendBackBody(reason, view.headSha),
      );
      if ("error" in signed) {
        throw new JudgeError(signed.error);
      }
      const done = await deps.runner.run(
        "gh",
        ["pr", "comment", String(pr), "--repo", repo, "--body", signed.body],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw new JudgeError(
          `gh pr comment failed for PR #${pr}: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun \`${sendBackRerun(pr, named)}\`.`,
        );
      }
    }
    await recordSendBack(
      context,
      ledger,
      { pr, label: sendBackLabel(reason, view.headSha), category },
      app,
    );
    deps.stdout(
      json
        ? `${JSON.stringify({ pr, sentBack: true, recorded: !app, ...carryJson(trail.carries ?? []) })}\n`
        : `${sentBackText(pr, repo, app)}${carryLines(trail.carries ?? [])}`,
    );
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

export const sendBackHelp: CommandHelp = {
  purpose:
    "Returns a change to its writer: posts the reason as a comment on the PR, where the orchestrator reads its queue, and records a send-back event with its category at the shared ledger, for origin only. It merges and approves nothing. It prints each carry as a carry line, and under --json as carries, with the send-back as one JSON object: pr, sentBack, recorded and carries. With the local overlay's marker-known-authors flag on, an earlier send-back comment on the head counts only from a trusted account; a left-out send-back is printed, and the command refuses when no ownerLogin is set or the fetch carries no author or type field. With the judge-role-check flag on in the local overlay, it sends back only for a session launched as a judge, or for a command with no claude process above it. With that flag off, the check refuses no role: it writes what it would say to stderr and to the ledger. With that flag on or off, it refuses outside a checkout. With that flag on, macOS is not supported until a source with clear boundaries is proven.",
  when: "For the judge, when the precheck fails or the change should not merge, with a reason the writer can act on.",
  whenNot:
    "When the change passes, approve and merge it instead. A pane that is not the judge reports to the judge, which sends the change back.",
  flags: {
    reason:
      "The reason the writer reads, one or more sentences; it is trimmed and must not be empty. Give it with --reason or with --reason-file, not both.",
    "reason-file":
      "A file to read the reason from, by path; giving it together with --reason is refused.",
    category: `The category the send-back counts under, one of: ${CATEGORY_LIST}.`,
    repo: "The owner/name of the repository whose PR is sent back, such as corekraft/undercurrent; without it, the main checkout's origin repository is named. For another repository (app mode) the reason is posted on that PR and no send-back event is recorded.",
  },
  operand: "The pull request number, a positive whole number.",
  examples: [
    {
      command:
        'harness judge send-back 942 --reason "The body declares no safety pattern." --category declaration',
      shows:
        "PR 942 sent back: the reason is posted on the PR and its send-back is recorded under declaration",
    },
    {
      command:
        "harness judge send-back 942 --reason-file reason.md --category failed-check",
      shows: "the same, with the reason read from reason.md",
    },
    {
      command:
        'harness judge send-back 5 --reason "The full run is red." --category failed-check --repo corekraft/undercurrent',
      shows:
        "PR 5 of corekraft/undercurrent sent back: the reason is posted on that PR, and no send-back event is recorded",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the reason is on the PR, and the send-back is recorded for origin only",
    },
    {
      code: 1,
      meaning:
        "refused: no reason, both reason flags given, a missing or unknown category, gh could not post the comment, the ledger rejected the event, or the owner's login or the reviews and comments cannot be read; stderr names the fix",
    },
    {
      code: 2,
      meaning:
        "a usage error: a flag the command does not declare, a second operand, or a flag with no value",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "posts one comment on the PR with the reason, signed with the pane's sender line, unless the same reason is already on that head and no approval of that head is newer than it; when a newer approval exists, it posts again. With the verdict-carry flag on in the local overlay, an approval carried onto that head counts as one on it; with the flag off, only an approval given on that head counts. With the verdict-carry flag on, git first fetches main and the head from GitHub, and a failed fetch carries nothing. Then it appends one send-back event to the shared ledger, unless the newest send-back on the PR already has this reason and category or --repo names another repository (app mode), where no event is appended; nothing is merged or approved",
  },
  seeAlso: ["judge precheck", "judge merge", "queue escalate"],
};

export const sendBackCommand: Command = {
  summary:
    "post the reason on a PR for its writer; origin's PRs also get a send-back event",
  operand: "pr",
  options: {
    reason: "string",
    "reason-file": "string",
    category: "string",
    repo: "string",
  },
  help: sendBackHelp,
  run: runSendBack,
};
