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
const WORKFLOW = "gh workflow run release.yaml --ref main";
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
  const { state, headRefOid } = JSON.parse(done.stdout) as {
    state: string;
    headRefOid: string;
  };
  return { state, head: headRefOid };
}

function refuseWithoutFlag(pr: number): JudgeError {
  return new JudgeError(
    `judge-release-proof is off in the local overlay, so PR #${pr} was not closed. Turn the flag on there, then ${rerun(pr)}.`,
  );
}

function refuseGitHubToken(pr: number): JudgeError {
  return new JudgeError(
    `GITHUB_TOKEN is set and GH_TOKEN is not, so gh would close and reopen PR #${pr} as the workflow token, which starts no checks. Run it with GH_TOKEN set to the factory identity, or with the host's gh login and no GITHUB_TOKEN, then ${rerun(pr)}.`,
  );
}

function refuseNotOpen(pr: number, state: string): JudgeError {
  return new JudgeError(
    `PR #${pr} is ${state.toLowerCase()}, not open, so it was not closed. Only an open release pull request is closed and reopened. Check it with \`gh pr view ${pr}\`, then ${rerun(pr)}.`,
  );
}

function refuseProof(pr: number, rule: number, reason: string): JudgeError {
  return new JudgeError(
    `PR #${pr} fails the release content proof, rule ${rule}: ${reason}. Nothing was closed. Run \`harness judge release-proof ${pr}\`, correct the cause, then ${rerun(pr)}.`,
  );
}

function refuseChecks(pr: number, head: string, present: string[]): JudgeError {
  return new JudgeError(
    `PR #${pr} already has ${present.join(", ")} on head ${head}, so it was not closed. Those checks are already on the head, so this command has no checks to start: read them with \`gh pr checks ${pr}\`.`,
  );
}

function refuseRun(pr: number, status: string, url: string): JudgeError {
  return new JudgeError(
    `a release run on main is ${status} (${url}), so PR #${pr} was not closed. Wait until it completes, then ${rerun(pr)}.`,
  );
}

async function close(target: Target): Promise<void> {
  const { pr, repo } = target;
  const done = await gh(target, ["pr", "close", String(pr), "--repo", repo]);
  if (done.code !== 0) {
    throw new JudgeError(
      `PR #${pr} was not closed, so nothing changed: gh pr close failed: ${done.stderr.trim()}. Check \`gh auth status\`, then ${rerun(pr)}.`,
    );
  }
}

async function reopen(target: Target): Promise<void> {
  const { pr, repo } = target;
  const done = await gh(target, ["pr", "reopen", String(pr), "--repo", repo]);
  if (done.code !== 0) {
    throw new JudgeError(
      `PR #${pr} is closed, and gh pr reopen failed: ${done.stderr.trim()}. Run \`gh pr reopen ${pr}\`. If GitHub refuses because the branch moved, run \`${WORKFLOW}\`.`,
    );
  }
}

async function refuseUnready(target: Target, before: PullState): Promise<void> {
  const { context, root, repo, pr } = target;
  const proof = await releaseContentProof(
    apiFor(context, root, repo, pr, false),
    repo,
    pr,
  );
  if (!proof.ok) {
    throw refuseProof(pr, proof.rule, proof.reason);
  }
  const view = await readPr(context, root, repo, pr, `${STEP} ${pr}`);
  const present = CHECKS.filter((name) => job(view, name).result !== "missing");
  if (present.length > 0) {
    throw refuseChecks(pr, before.head, present);
  }
  const run = await activeReleaseRun(
    apiFor(context, root, repo, pr, false),
    repo,
  );
  if (run !== undefined) {
    throw refuseRun(pr, run.status, run.url);
  }
}

async function release(context: CommandContext): Promise<void> {
  const { deps } = context;
  const pr = prNumber(context.operand, USAGE);
  if (!(await releaseProofOn(deps))) {
    throw refuseWithoutFlag(pr);
  }
  if (!deps.env["GH_TOKEN"] && deps.env["GITHUB_TOKEN"]) {
    throw refuseGitHubToken(pr);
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
    throw refuseNotOpen(pr, before.state);
  }
  await refuseUnready(target, before);
  await close(target);
  await reopen(target);
  const after = await pullOf(target);
  if (after.state !== "OPEN" || after.head !== before.head) {
    throw new JudgeError(
      `PR #${pr} is ${after.state.toLowerCase()} at head ${after.head}, not open at its proven head ${before.head}. Do not merge it. Run \`harness judge release-proof ${pr}\` on the head it has now.`,
    );
  }
  deps.stdout(
    `PR #${pr} was closed and reopened at its proven head ${before.head}.\n`,
  );
}

export const releaseChecksCommand = {
  summary:
    "closes and reopens a release pull request, so its checks start on the proven head",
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
