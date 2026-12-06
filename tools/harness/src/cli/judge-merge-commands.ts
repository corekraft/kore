import {
  JudgeError,
  hasSentBack,
  readPr,
  sendBackBody,
  summary,
  type ItemVerdict,
} from "../judge/index.js";
import {
  SEND_BACK_CATEGORIES,
  type SendBackCategory,
} from "../ledger/index.js";
import {
  REPOSITORY_OPTIONS,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import {
  FAILED,
  failed,
  openJudgeLedger,
  prNumber,
  record,
  repoOf,
  reviewersOf,
  checkedPrecheck,
} from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";
import { readTextOption } from "./text-option.js";
import { mergeHelp, sendBackHelp } from "./judge-merge-help.js";

const MERGE_USAGE =
  "Run `harness judge merge <pr> [--json] [--reviewer <login>[,<login>]] [--repo <owner/name>]`.";
const SEND_BACK_USAGE =
  'Run `harness judge send-back <pr> --reason "<why>" --category <category>`.';
const CATEGORY_LIST = SEND_BACK_CATEGORIES.join(", ");
const LABEL_MAX = 100;

function categoryOf(value: string | boolean | undefined): SendBackCategory {
  if (value === undefined || value === "" || value === true) {
    throw new JudgeError(
      `A send-back needs a --category. Use one of: ${CATEGORY_LIST}. ${SEND_BACK_USAGE}`,
    );
  }
  const found = SEND_BACK_CATEGORIES.find((c) => c === value);
  if (found === undefined) {
    throw new JudgeError(
      `"${value}" is not a send-back category. Use one of: ${CATEGORY_LIST}. ${SEND_BACK_USAGE}`,
    );
  }
  return found;
}

function auditLines(audited: readonly ItemVerdict[]): string {
  return audited
    .map(
      (a) =>
        `audit: ${a.item} ${a.result}${a.detail === undefined || a.detail === "" ? "" : ` (${a.detail})`}; logged, did not block the merge\n`,
    )
    .join("");
}

function unverifiedLines(unverified: readonly string[]): string {
  return unverified
    .map((item) => `unverified: ${item}; did not block the merge\n`)
    .join("");
}

async function mergeStateOf(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
): Promise<string | undefined> {
  const done = await context.deps.runner.run(
    "gh",
    ["pr", "view", String(pr), "--repo", repo, "--json", "mergeStateStatus"],
    { cwd: root },
  );
  if (done.code !== 0) {
    return undefined;
  }
  try {
    const state = (JSON.parse(done.stdout) as { mergeStateStatus?: unknown })
      .mergeStateStatus;
    return typeof state === "string" ? state : undefined;
  } catch {
    return undefined;
  }
}

function refusalOf(pr: number, app: boolean, repo: string): string {
  if (app) {
    return `PR #${pr} was not merged: the precheck did not pass. Fix what it reports in ${repo}, then rerun \`harness judge merge ${pr} --repo ${repo}\`.`;
  }
  return `PR #${pr} was not merged: the precheck did not pass. Fix what it reports, or send the change back with \`harness judge send-back ${pr} --reason <why> --category <category>\`.`;
}

function repoHint(app: boolean, repo: string): string {
  return app ? ` --repo ${repo}` : "";
}

function behindMessage(pr: number, hint: string): string {
  return `PR #${pr} was not merged: its branch is behind main. Next step: the orchestrator tells the writer to merge origin/main into its branch (never rebase or force-push), or run \`gh pr update-branch ${pr}${hint}\`; then rerun \`harness judge merge ${pr}${hint}\` once its checks pass.`;
}

async function runMerge(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const pr = prNumber(context.operand, MERGE_USAGE);
    const root = await deps.root();
    const repo = await repoOf(context);
    const app = await appModeOf(context);
    const reviewers = await reviewersOf(context, repo);
    const report = app
      ? await checkedPrecheck(context, root, repo, pr, reviewers, true)
      : await checkedPrecheck(context, root, repo, pr, reviewers);
    if (!app) {
      await record(context, report);
    }
    if (!report.ok || report.head === undefined || report.head === "") {
      deps.stdout(
        json
          ? `${JSON.stringify({ ...report, merged: false })}\n`
          : summary(report),
      );
      deps.stderr(`${refusalOf(pr, app, repo)}\n`);
      return FAILED;
    }
    const done = await deps.runner.run(
      "gh",
      [
        "pr",
        "merge",
        String(pr),
        "--repo",
        repo,
        "--squash",
        "--match-head-commit",
        report.head,
      ],
      { cwd: root },
    );
    if (done.code !== 0) {
      if ((await mergeStateOf(context, root, repo, pr)) === "BEHIND") {
        throw new JudgeError(behindMessage(pr, repoHint(app, repo)));
      }
      throw new JudgeError(
        `gh pr merge failed for PR #${pr}: ${done.stderr.trim()}. If the head moved, rerun \`harness judge merge ${pr}${repoHint(app, repo)}\` to verify the new commit.`,
      );
    }
    const audited = report.audited ?? [];
    const unverified = app ? (report.unverified ?? []) : [];
    deps.stdout(
      json
        ? `${JSON.stringify({ pr, merged: true, head: report.head, ...(audited.length === 0 ? {} : { audited }), ...(unverified.length === 0 ? {} : { unverified }) })}\n`
        : `PR #${pr}: squash-merged at ${report.head}\n${auditLines(audited)}${unverifiedLines(unverified)}`,
    );
    return 0;
  } catch (error) {
    return failed(context, error);
  }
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

async function reasonOf(context: CommandContext, pr: number): Promise<string> {
  const { deps } = context;
  const read = await readTextOption(
    {
      name: "reason",
      value: "<why>",
      noun: "reason",
      rerun: `\`harness judge send-back ${pr}\``,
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
    throw new JudgeError(`A send-back needs a reason. ${SEND_BACK_USAGE}`);
  }
  return reason;
}

async function runSendBack(context: CommandContext): Promise<number> {
  const { deps } = context;
  try {
    const pr = prNumber(context.operand, SEND_BACK_USAGE);
    const reason = await reasonOf(context, pr);
    const category = categoryOf(context.options["category"]);
    const root = await deps.root();
    const repo = await repoOf(context);
    const app = await appModeOf(context);
    const ledger = await openJudgeLedger(context);
    const view = await readPr(context, root, repo, pr);
    if (!hasSentBack(view, reason)) {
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
          `gh pr comment failed for PR #${pr}: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun \`harness judge send-back ${pr}\`.`,
        );
      }
    }
    await recordSendBack(
      context,
      ledger,
      { pr, label: labelFor(reason, view.headSha), category },
      app,
    );
    deps.stdout(`PR #${pr}: sent back with the reason on the queue\n`);
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

export const mergeCommand: Command = {
  summary: "squash-merge a PR's verified head, if the precheck passes",
  operand: "pr",
  options: { reviewer: "string", ...REPOSITORY_OPTIONS },
  help: mergeHelp,
  run: runMerge,
};

export const mergeCommands: Record<string, Command> = {
  merge: mergeCommand,
  "send-back": {
    summary:
      "post the reason on a PR for its writer and record a send-back event",
    operand: "pr",
    options: {
      reason: "string",
      "reason-file": "string",
      category: "string",
      ...REPOSITORY_OPTIONS,
    },
    help: sendBackHelp,
    run: runSendBack,
  },
};
