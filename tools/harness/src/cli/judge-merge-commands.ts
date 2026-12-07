import { JudgeError, summary, type ItemVerdict } from "../judge/index.js";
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
import { sendBackCommand } from "./judge-send-back-commands.js";

const MERGE_USAGE =
  "Run `harness judge merge <pr> [--json] [--reviewer <login>[,<login>]] [--repo <owner/name>]`.";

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
