import { featureEnabled, type Environment } from "../config/index.js";
import {
  planRevert,
  type RevertInput,
  type RevertPlan,
} from "./revert-record.js";
import {
  decideRevertWatch,
  type RevertWatchObservation,
  type RevertWatchPorts,
} from "./revert-watch-decision.js";
import type { RevertTargetPorts } from "./revert-target.js";

const revertPassFlag = "app-delivery-revert";

export interface RevertedPort {
  revertedPullRequest(
    repository: string,
    bumpCommit: string,
  ): Promise<string | undefined>;
}

export interface RevertRunResult {
  code: number;
  stderr: string;
}

export interface RevertRunnerPort {
  run(repository: string, command: readonly string[]): Promise<RevertRunResult>;
}

export interface RevertPullRequestPort {
  open(plan: RevertPlan): Promise<string>;
}

export type RevertPassPorts = RevertWatchPorts &
  RevertTargetPorts & {
    reverted: RevertedPort;
    runner: RevertRunnerPort;
    pullRequest: RevertPullRequestPort;
  };

export type RevertPassResult =
  | { action: "wait" | "healthy" | "refused"; reason: string }
  | { action: "reverted"; pullRequest: string; rejectedDigest: string }
  | { action: "failed"; item: "revert"; reason: string };

async function attempt(
  run: () => Promise<RevertRunResult>,
): Promise<RevertRunResult> {
  try {
    return await run();
  } catch (error) {
    return {
      code: 1,
      stderr: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function runRevertPass(
  environment: Pick<Environment, "features">,
  observation: RevertWatchObservation,
  input: RevertInput,
  ports: RevertPassPorts,
): Promise<RevertPassResult> {
  if (!featureEnabled(environment, revertPassFlag)) {
    return {
      action: "refused",
      reason: `the revert pass refused the revert of ${input.service}, because the flag ${revertPassFlag} is off. To fix: ${revertPassFlag} must be on in this environment, which only harness flag activate sets after a recorded live-run outcome.`,
    };
  }

  const decision = await decideRevertWatch(environment, observation, ports);
  if (decision.action !== "revert") {
    return { action: decision.action, reason: decision.reason };
  }

  const planned = await planRevert(environment, input, ports);
  if (planned.verdict === "fail") {
    return { action: "refused", reason: planned.reason };
  }
  const { plan } = planned;

  const existing = await ports.reverted.revertedPullRequest(
    plan.repository,
    input.bumpCommit,
  );
  if (existing !== undefined) {
    return {
      action: "reverted",
      pullRequest: existing,
      rejectedDigest: input.badDigest,
    };
  }

  const ran = await attempt(() =>
    ports.runner.run(plan.repository, plan.command),
  );
  if (ran.code !== 0) {
    const aborted = await attempt(() =>
      ports.runner.run(plan.repository, ["git", "revert", "--abort"]),
    );
    const abortNote =
      aborted.code === 0
        ? "git revert --abort ran"
        : `git revert --abort failed too: ${aborted.stderr}`;
    return {
      action: "failed",
      item: "revert",
      reason: `the revert of ${input.service} failed at ${plan.command.join(" ")} in ${plan.repository}: ${ran.stderr}. ${abortNote}. To fix: check ${plan.repository} for a half-done revert of ${input.bumpCommit}, resolve it by hand, then run the revert pass again.`,
    };
  }

  return {
    action: "reverted",
    pullRequest: await ports.pullRequest.open(plan),
    rejectedDigest: input.badDigest,
  };
}
