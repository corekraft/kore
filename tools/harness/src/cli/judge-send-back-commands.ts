import {
  JudgeError,
  hasSentBack,
  judgeApprovedAfter,
  readPr,
  sendBackBody,
  sentBackAt,
  trailOf,
  type PrView,
} from "../judge/index.js";
import {
  SEND_BACK_CATEGORIES,
  type SendBackCategory,
} from "../ledger/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { failed, openJudgeLedger, prNumber, repoOf } from "./judge-shared.js";
import { sendBackHelp } from "./judge-merge-help.js";
import { appModeOf } from "./judge-target.js";
import { readTextOption } from "./text-option.js";

const SEND_BACK_USAGE =
  'Run `harness judge send-back <pr> --reason "<why>" --category <category> [--repo <owner/name>]`.';
const CATEGORY_LIST = SEND_BACK_CATEGORIES.join(", ");
const LABEL_MAX = 100;

function namedOf(context: CommandContext): string | undefined {
  const flag = context.options["repo"];
  return typeof flag === "string" ? flag : undefined;
}

function sendBackUsage(named: string | undefined): string {
  return named === undefined
    ? SEND_BACK_USAGE
    : `Run \`harness judge send-back <pr> --reason "<why>" --category <category> --repo ${named}\`.`;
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

function labelFor(reason: string, head: string): string {
  const tail = ` @${head.slice(0, 7)}`;
  const line = reason
    .split("")
    .map((ch) =>
      ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f ? " " : ch,
    )
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  const room = LABEL_MAX - tail.length;
  return `${line.length <= room ? line : `${line.slice(0, room - 1)}…`}${tail}`;
}

interface SentBack {
  pr: number;
  label: string;
  category: SendBackCategory;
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
  const { pr, label, category } = sent;
  const logged = await ledger.list({ kind: "send-back" });
  const newest = logged.events.filter((e) => e.number === pr).at(-1);
  if (newest?.label === label && newest?.category === category) {
    return;
  }
  const event = await ledger.record({
    source: "github",
    kind: "send-back",
    occurredAt: context.deps.clock.now().toISOString(),
    number: pr,
    label,
    category,
  });
  if (!event.ok) {
    throw new JudgeError(
      `The reason is on PR #${pr}, but its ledger event was rejected: ${event.message} Fix the ledger, then rerun \`harness judge send-back ${pr}\`; the comment is not posted twice.`,
    );
  }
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

interface Target {
  readonly root: string;
  readonly repo: string;
  readonly pr: number;
}

async function postDue(
  context: CommandContext,
  target: Target,
  view: PrView,
  reason: string,
): Promise<boolean> {
  if (!hasSentBack(view, reason)) {
    return true;
  }
  const trail = await trailOf(context, target.root, target.repo, target.pr);
  return judgeApprovedAfter(trail, view.headSha, sentBackAt(view, reason));
}

async function runSendBack(context: CommandContext): Promise<number> {
  const { deps } = context;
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
    if (await postDue(context, { root, repo, pr }, view, reason)) {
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
      { pr, label: labelFor(reason, view.headSha), category },
      app,
    );
    deps.stdout(
      app
        ? `PR #${pr} of ${repo}: sent back; the reason is on that PR and no send-back event is recorded\n`
        : `PR #${pr}: sent back with the reason on the queue\n`,
    );
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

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
