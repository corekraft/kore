import {
  approvalFor,
  approvalText,
  JudgeError,
  summary,
  type Approval,
  type Carry,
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
  repoOf,
  reviewersOf,
  checkedPrecheck,
} from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";
import { mergeHelp } from "./judge-merge-help.js";
import {
  mergeRelease,
  refuseMerged,
  type ReleaseMerge,
} from "./judge-merge-release.js";
import { sendBackCommand } from "./judge-send-back-commands.js";
import { carryJson, carryLines, trailFor } from "./judge-verdict.js";

const MAIN_BRANCH = "main";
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

interface Verdict {
  readonly approval: Approval;
  readonly carries: readonly Carry[];
}

interface Scope {
  readonly context: CommandContext;
  readonly root: string;
  readonly repo: string;
  readonly pr: number;
  readonly app: boolean;
}

async function verdictOf(scope: Scope, head: string): Promise<Verdict> {
  const { context, root, repo, pr, app } = scope;
  const hint = repoHint(app, repo);
  const trail = await trailFor(context, {
    root,
    repo,
    pr,
    rerun: `harness judge merge ${pr}${hint}`,
  });
  const carries = trail.carries ?? [];
  try {
    return {
      approval: approvalFor(trail, head, pr, {
        merge: `harness judge merge ${pr}${hint}`,
      }),
      carries,
    };
  } catch (error) {
    printCarriesOf(context, pr, carries);
    throw error;
  }
}

function printCarriesOf(
  context: CommandContext,
  pr: number,
  carries: readonly Carry[],
): void {
  if (carries.length === 0) {
    return;
  }
  const { deps, json } = context;
  deps.stdout(
    json
      ? `${JSON.stringify({ pr, merged: false, ...carryJson(carries) })}\n`
      : carryLines(carries),
  );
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

function resultsOf(report: Report, app: boolean) {
  return {
    audited: report.audited ?? [],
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

function repoHint(app: boolean, repo: string): string {
  return app ? ` --repo ${repo}` : "";
}

function behindMessage(pr: number, hint: string): string {
  return `PR #${pr} was not merged: its branch is behind main. Next step: the orchestrator tells the writer to merge origin/main into its branch (never rebase or force-push), or run \`gh pr update-branch ${pr}${hint}\`; then rerun \`harness judge merge ${pr}${hint}\` once its checks pass.`;
}

function unreadableBehindMessage(
  pr: number,
  repo: string,
  head: string,
  hint: string,
): string {
  return `PR #${pr} was not merged: could not read whether its branch is behind main. Run \`gh api repos/${repo}/compare/${MAIN_BRANCH}...${head}\` to read it, then rerun \`harness judge merge ${pr}${hint}\` once it can be read.`;
}

async function refuseIfBehindMain(
  { context, root, repo, pr, head }: ReleaseMerge,
  app: boolean,
): Promise<void> {
  const hint = repoHint(app, repo);
  const done = await context.deps.runner.run(
    "gh",
    [
      "api",
      `repos/${repo}/compare/${MAIN_BRANCH}...${head}`,
      "--jq",
      ".behind_by",
    ],
    { cwd: root },
  );
  const behind = done.stdout.trim();
  if (done.code !== 0 || !/^\d+$/.test(behind)) {
    throw new JudgeError(unreadableBehindMessage(pr, repo, head, hint));
  }
  if (Number(behind) > 0) {
    throw new JudgeError(behindMessage(pr, hint));
  }
}

async function squashMerge(
  { context, root, repo, pr, head }: ReleaseMerge,
  app: boolean,
): Promise<void> {
  await refuseIfBehindMain({ context, root, repo, pr, head }, app);
  const done = await context.deps.runner.run(
    "gh",
    [
      "pr",
      "merge",
      String(pr),
      "--repo",
      repo,
      "--squash",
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
    if (report.releaseProof !== undefined) {
      await refuseMerged({ context, root, repo, pr });
    }
    if (!report.ok || report.head === undefined || report.head === "") {
      return refused(context, report, pr, app, repo);
    }
    const { approval, carries } = await verdictOf(
      { context, root, repo, pr, app },
      report.head,
    );
    const scope = { context, root, repo, pr, head: report.head };
    await (report.releaseProof === undefined
      ? squashMerge(scope, app)
      : mergeRelease(scope));
    const { audited, unverified } = resultsOf(report, app);
    deps.stdout(
      json
        ? `${JSON.stringify({ pr, merged: true, head: report.head, approval: approvalJson(approval), ...carryJson(carries), ...(audited.length === 0 ? {} : { audited }), ...(unverified.length === 0 ? {} : { unverified }) })}\n`
        : `PR #${pr}: squash-merged at ${report.head} on ${approvalText(approval)}\n${carryLines(carries)}${auditLines(audited)}${unverifiedLines(unverified)}`,
    );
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
  "send-back": sendBackCommand,
};
