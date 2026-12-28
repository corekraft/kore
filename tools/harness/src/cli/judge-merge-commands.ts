import {
  approvalText,
  JudgeError,
  mainRedGate,
  MAIN_RED_RULE,
  requireJudge,
  summary,
  type Approval,
  type ItemVerdict,
  type Report,
} from "../judge/index.js";
import {
  REPOSITORY_OPTIONS,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import {
  FAILED,
  failed,
  prNumber,
  record,
  reviewersOf,
  checkedPrecheck,
} from "./judge-shared.js";
import { mergeHelp } from "./judge-merge-help.js";
import {
  mergeRelease,
  refuseMerged,
  type ReleaseMerge,
} from "./judge-merge-release.js";
import { sendBackCommand } from "./judge-send-back-commands.js";
import {
  carryJson,
  carryLines,
  repoHint,
  squashBodyOf,
  targetOf,
  verdictOf,
} from "./judge-merge-verdict.js";
import {
  closeTickets,
  planTickets,
  type TicketOutcome,
} from "./judge-merge-tickets.js";

const MERGE_USAGE =
  "Run `harness judge merge <pr> [--json] [--reviewer <login>[,<login>]] [--repo <owner/name>]`.";

function approvalJson(approval: Approval) {
  return {
    kind: approval.kind,
    by: approval.login,
    at: approval.at,
    ...(approval.carriedFrom === undefined
      ? {}
      : { carriedFrom: approval.carriedFrom }),
  };
}

function ticketLines(outcome: TicketOutcome | undefined): string {
  if (outcome === undefined) {
    return "";
  }
  return [
    ...outcome.closed.map((url) => `closed: ${url}\n`),
    ...outcome.leftOpen.map(
      (item) =>
        `left open: ${item.url} is an idea ticket. It closes only through its outcome: run \`${item.command}\`.\n`,
    ),
  ].join("");
}

function unclosedLines(pr: number, outcome: TicketOutcome | undefined): string {
  return (outcome?.unclosed ?? [])
    .map(
      (item) =>
        `PR #${pr} merged, but ticket ${item.title === undefined ? item.url : `"${item.title}" (${item.url})`} stayed open: ${item.reason}. Close it with \`${item.command}\`.\n`,
    )
    .join("");
}

function refused(
  context: CommandContext,
  report: Report,
  pr: number,
  app: boolean,
  repo: string,
): number {
  const { deps, json } = context;
  deps.stdout(
    json
      ? `${JSON.stringify({ ...report, merged: false })}\n`
      : summary(report),
  );
  deps.stderr(`${refusalOf(pr, app, repo)}\n`);
  return FAILED;
}

async function mainRedAudit(
  context: CommandContext,
  root: string,
  target: { repo: string; pr: number; head: string; rerun: string },
): Promise<ItemVerdict[]> {
  const { deps } = context;
  const gate = await mainRedGate({
    fs: deps.fs,
    runner: deps.runner,
    root,
    ...target,
  });
  if (gate?.refusal === undefined) {
    return [];
  }
  if (gate.mode === "enforce") {
    throw new JudgeError(gate.refusal);
  }
  return [
    {
      item: MAIN_RED_RULE,
      rule: MAIN_RED_RULE,
      mode: "audit",
      result: "fail",
      detail: gate.refusal,
    },
  ];
}

function resultsOf(report: Report, app: boolean, extra: ItemVerdict[]) {
  return {
    audited: [...(report.audited ?? []), ...extra],
    unverified: app ? (report.unverified ?? []) : [],
  };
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

function behindMessage(pr: number, hint: string): string {
  return `PR #${pr} was not merged: its branch is behind main. Next step: the orchestrator tells the writer to merge origin/main into its branch (never rebase or force-push), or run \`gh pr update-branch ${pr}${hint}\`; then rerun \`harness judge merge ${pr}${hint}\` once its checks pass.`;
}

async function squashMerge(
  { context, root, repo, pr, head }: ReleaseMerge,
  app: boolean,
): Promise<void> {
  const body = await squashBodyOf(context, root, repo, pr);
  const done = await context.deps.runner.run(
    "gh",
    [
      "pr",
      "merge",
      String(pr),
      "--repo",
      repo,
      "--squash",
      "--body",
      body,
      "--match-head-commit",
      head,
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
}

async function runMerge(
  context: CommandContext,
  act: "merge" | "land",
): Promise<number> {
  const { deps, json } = context;
  try {
    const pr = prNumber(context.operand, MERGE_USAGE);
    const root = await deps.root();
    const { repo, app } = await targetOf(context);
    const reviewers = await reviewersOf(context, repo);
    const report = app
      ? await checkedPrecheck(context, root, repo, pr, reviewers, true)
      : await checkedPrecheck(context, root, repo, pr, reviewers);
    if (!app) {
      await record(context, report);
    }
    if (report.releaseProof !== undefined) {
      await refuseMerged({ context, root, repo, pr });
    }
    if (!report.ok || report.head === undefined || report.head === "") {
      return refused(context, report, pr, app, repo);
    }
    const redAudit = await mainRedAudit(context, root, {
      repo,
      pr,
      head: report.head,
      rerun: `harness judge merge ${pr}${repoHint(app, repo)}`,
    });
    const { approval, carries } = await verdictOf(
      { context, root, repo, pr, app },
      report.head,
    );
    const tickets = await planTickets(
      context,
      root,
      { repo, pr, rerun: `harness judge merge ${pr}${repoHint(app, repo)}` },
      report.idea,
    );
    await requireJudge(deps, act);
    await (report.releaseProof === undefined
      ? squashMerge({ context, root, repo, pr, head: report.head }, app)
      : mergeRelease({ context, root, repo, pr, head: report.head }));
    const outcome =
      tickets === undefined
        ? undefined
        : await closeTickets(context, root, tickets);
    const { audited, unverified } = resultsOf(report, app, redAudit);
    deps.stdout(
      json
        ? `${JSON.stringify({ pr, merged: true, head: report.head, approval: approvalJson(approval), ...carryJson(carries), ...(audited.length === 0 ? {} : { audited }), ...(unverified.length === 0 ? {} : { unverified }), ...(outcome === undefined ? {} : { tickets: outcome }) })}\n`
        : `PR #${pr}: squash-merged at ${report.head} on ${approvalText(approval)}\n${carryLines(carries)}${auditLines(audited)}${unverifiedLines(unverified)}${ticketLines(outcome)}`,
    );
    deps.stderr(unclosedLines(pr, outcome));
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
  run: (context) => runMerge(context, "merge"),
};

export const landMerge = (context: CommandContext): Promise<number> =>
  runMerge(context, "land");

export const mergeCommands: Record<string, Command> = {
  merge: mergeCommand,
  "send-back": sendBackCommand,
};
