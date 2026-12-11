import {
  activeReleaseRun,
  apiFor,
  job,
  JudgeError,
  readPr,
  releaseContentProof,
  releaseProofOn,
} from "../judge/index.js";
import type { Command, CommandContext, RunResult } from "../runtime/index.js";
import { failed, prNumber } from "./judge-shared.js";
import { repoName } from "./queue-gh.js";
import { releaseChecksHelp } from "./queue-release-checks-help.js";

const USAGE = "Run `harness queue release-checks <pr>`.";
const CHECKS = ["check", "scan", "integration"];
const STEP = "harness queue release-checks";

interface Target {
  readonly context: CommandContext;
  readonly root: string;
  readonly repo: string;
  readonly pr: number;
}

interface PullState {
  readonly state: string;
  readonly head: string;
}

const rerun = (pr: number): string => `rerun \`${STEP} ${pr}\``;

function gh(target: Target, args: readonly string[]): Promise<RunResult> {
  return target.context.deps.runner.run("gh", args, { cwd: target.root });
}

function reopenStep({ pr, repo }: Target): string {
  return `Run \`gh pr reopen ${pr} --repo ${repo}\` to reopen it. If GitHub refuses that because the branch moved, run \`gh workflow run release.yaml --ref main\` instead.`;
}

function reopenFailure(target: Target, cause: string): JudgeError {
  return new JudgeError(`${cause} ${reopenStep(target)}`);
}

async function pullOf(target: Target): Promise<PullState> {
  const { pr, repo } = target;
  const done = await gh(target, [
    "pr",
    "view",
    String(pr),
    "--repo",
    repo,
    "--json",
    "state,headRefOid",
  ]);
  if (done.code !== 0) {
    throw new JudgeError(
      `gh pr view failed for PR #${pr}: ${done.stderr.trim()}. Check \`gh auth status\`, then ${rerun(pr)}.`,
    );
  }
  const parsed: unknown = JSON.parse(done.stdout);
  if (!isPullRead(parsed)) {
    throw new JudgeError(
      `gh pr view returned unreadable output for PR #${pr}. Check \`gh auth status\`, then ${rerun(pr)}.`,
    );
  }
  return { state: parsed.state, head: parsed.headRefOid };
}

function isPullRead(
  value: unknown,
): value is { state: string; headRefOid: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "state" in value &&
    typeof value.state === "string" &&
    "headRefOid" in value &&
    typeof value.headRefOid === "string"
  );
}

async function refuseUnready(target: Target, before: PullState): Promise<void> {
  const { context, root, repo, pr } = target;
  const proof = await releaseContentProof(
    apiFor(context, root, repo, pr, false),
    repo,
    pr,
  );
  if (!proof.ok) {
    throw new JudgeError(
      `PR #${pr} fails the release content proof, rule ${proof.rule}: ${proof.reason}. Nothing was closed. Run \`harness judge release-proof ${pr}\`, correct the cause, then ${rerun(pr)}.`,
    );
  }
  const view = await readPr(context, root, repo, pr, `${STEP} ${pr}`);
  const present = CHECKS.filter((name) => job(view, name).result !== "missing");
  if (present.length > 0) {
    throw new JudgeError(
      `PR #${pr} already has ${present.join(", ")} on head ${before.head}, so it was not closed. Those checks are already on the head, so this command has no checks to start: read them with \`gh pr checks ${pr}\`.`,
    );
  }
  const run = await activeReleaseRun(
    apiFor(context, root, repo, pr, false),
    repo,
  );
  if (run !== undefined) {
    throw new JudgeError(
      `a release run on main is ${run.status} (${run.url}), so PR #${pr} was not closed. Wait until it completes, then ${rerun(pr)}.`,
    );
  }
}

async function pullAfterReopen(target: Target): Promise<PullState> {
  try {
    return await pullOf(target);
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    throw reopenFailure(
      target,
      `PR #${target.pr} was reopened, but reading it again failed: ${error.message}`,
    );
  }
}

async function closeAndReopen(target: Target, head: string): Promise<void> {
  const { pr, repo } = target;
  const closed = await gh(target, ["pr", "close", String(pr), "--repo", repo]);
  if (closed.code !== 0) {
    throw new JudgeError(
      `gh pr close failed for PR #${pr}: ${closed.stderr.trim()}. Nothing was reopened. Read the pull request with \`gh pr view ${pr}\`, check \`gh auth status\`, then ${rerun(pr)}.`,
    );
  }
  const reopened = await gh(target, [
    "pr",
    "reopen",
    String(pr),
    "--repo",
    repo,
  ]);
  if (reopened.code !== 0) {
    throw reopenFailure(
      target,
      `gh pr reopen failed for PR #${pr}: ${reopened.stderr.trim()}. PR #${pr} is closed now.`,
    );
  }
  const after = await pullAfterReopen(target);
  if (after.state !== "OPEN") {
    throw reopenFailure(
      target,
      `gh pr reopen returned, but PR #${pr} is ${after.state.toLowerCase()}.`,
    );
  }
  if (after.head !== head) {
    throw new JudgeError(
      `PR #${pr} was closed and reopened, but its head moved from ${head} to ${after.head} while it was closed. The release content proof passed on ${head}, so this command stops here. Run \`harness judge release-proof ${pr}\` on ${after.head}. If the branch moved, run \`gh workflow run release.yaml --ref main\`.`,
    );
  }
}

async function release(context: CommandContext): Promise<void> {
  const { deps } = context;
  const pr = prNumber(context.operand, USAGE);
  if (!(await releaseProofOn(deps))) {
    throw new JudgeError(
      `judge-release-proof is off in the local overlay, so PR #${pr} was not closed. Turn the flag on there, then ${rerun(pr)}.`,
    );
  }
  if (!deps.env["GH_TOKEN"] && deps.env["GITHUB_TOKEN"]) {
    throw new JudgeError(
      `GITHUB_TOKEN is set and GH_TOKEN is not, so gh would close and reopen PR #${pr} as the workflow token, which starts no checks. Run it with GH_TOKEN set to the factory identity, or with the host's gh login and no GITHUB_TOKEN, then ${rerun(pr)}.`,
    );
  }
  const root = await deps.root();
  const target: Target = {
    context,
    root,
    repo: await repoName(context, root),
    pr,
  };
  const before = await pullOf(target);
  if (before.state !== "OPEN") {
    throw new JudgeError(
      `PR #${pr} is ${before.state.toLowerCase()}, not open, so it was not closed. Only an open release pull request is closed and reopened. Check it with \`gh pr view ${pr}\`, then ${rerun(pr)}.`,
    );
  }
  await refuseUnready(target, before);
  await closeAndReopen(target, before.head);
  deps.stdout(
    `PR #${pr} was closed and reopened at head ${before.head}. Its checks start now: read them with \`gh pr checks ${pr}\`.\n`,
  );
}

export const releaseChecksCommand = {
  summary:
    "closes and reopens a release pull request to start its checks, once every refusal passes",
  operand: "pr",
  help: releaseChecksHelp,
  run: async (context: CommandContext): Promise<number> => {
    try {
      await release(context);
      return 0;
    } catch (error) {
      return failed(context, error);
    }
  },
} satisfies Command;
