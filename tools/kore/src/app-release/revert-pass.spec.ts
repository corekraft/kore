import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { planRevert, type RevertPlan } from "./revert-record.js";
import { runRevertPass, type RevertState } from "./revert-pass.js";
import { decideRevertWatch } from "./revert-watch-decision.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("./revert-watch-decision.js", () => ({ decideRevertWatch: vi.fn() }));
vi.mock("./revert-record.js", () => ({ planRevert: vi.fn() }));

const environment = { features: { "app-delivery-revert": true } };
const repository = "corekraft/leads-app";
const pullRequestLink = "https://github.com/corekraft/leads-app/pull/9";
const bumpCommit = "c".repeat(40);
const badDigest = `sha256:${"a".repeat(64)}`;
const targetDigest = `sha256:${"b".repeat(64)}`;
const record = {
  metadata: { name: "leads" },
  spec: {
    commit: "d".repeat(40),
    revertWindowMinutes: 15,
    components: { frontend: { digest: badDigest, attestation: "att" } },
  },
};
const input = {
  service: "leads",
  repository,
  badDigest,
  targetDigest,
  bumpCommit,
  record,
};
const observation = {
  app: record,
  bumpedAt: new Date("2026-12-18T10:00:00Z"),
  now: new Date("2026-12-18T10:20:00Z"),
};
const plan: RevertPlan = {
  repository,
  command: ["git", "revert", "--no-edit", bumpCommit],
  record: {
    ...record,
    spec: {
      ...record.spec,
      components: {
        frontend: {
          digest: badDigest,
          attestation: "att",
          rejected: [badDigest],
        },
      },
    },
  },
};

function portsOf() {
  return {
    applicationStatus: { status: vi.fn() },
    ranOnVps: { ranOnVpsDigests: vi.fn() },
    verified: { verifiedDigests: vi.fn() },
    rejected: { rejectedDigests: vi.fn() },
    reverted: {
      revertState: vi.fn(async (): Promise<RevertState> => ({
        reverted: false,
      })),
    },
    runner: { run: vi.fn(async () => ({ code: 0, stderr: "" })) },
    pullRequest: { open: vi.fn(async () => pullRequestLink) },
  };
}

function failureReason(stderr: string): string {
  return `the revert of leads failed at git revert --no-edit ${bumpCommit} in ${repository}: ${stderr}. git revert --abort ran. To fix: check ${repository} for a half-done revert of ${bumpCommit}, resolve it by hand, then run the revert pass again.`;
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset().mockReturnValue(true);
  vi.mocked(decideRevertWatch).mockReset().mockResolvedValue({
    action: "revert",
    reason: "leads is not Synced and Healthy after its window",
  });
  vi.mocked(planRevert).mockReset().mockResolvedValue({
    item: "revert",
    verdict: "pass",
    plan,
  });
});

test("refuses, names the flag and calls no port while app-delivery-revert is off", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const ports = portsOf();

  expect(await runRevertPass(environment, observation, input, ports)).toEqual({
    action: "refused",
    reason: expect.stringContaining("app-delivery-revert is off"),
  });
  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    "app-delivery-revert",
  );
  expect(decideRevertWatch).not.toHaveBeenCalled();
  expect(ports.runner.run).not.toHaveBeenCalled();
  expect(ports.pullRequest.open).not.toHaveBeenCalled();
});

test("returns the answer of the watch as it is and runs nothing after it for wait, healthy and refused", async () => {
  const answers = [
    { action: "wait", reason: "leads has not ended its window" },
    { action: "healthy", reason: "leads is Synced and Healthy" },
    { action: "refused", reason: "the watch could not read Argo CD" },
  ] as const;

  for (const answer of answers) {
    vi.mocked(decideRevertWatch).mockResolvedValue(answer);
    const ports = portsOf();

    expect(await runRevertPass(environment, observation, input, ports)).toEqual(
      answer,
    );
    expect(planRevert).not.toHaveBeenCalled();
    expect(ports.reverted.revertState).not.toHaveBeenCalled();
    expect(ports.runner.run).not.toHaveBeenCalled();
    expect(ports.pullRequest.open).not.toHaveBeenCalled();
  }
});

test("refuses with the reason of the plan and reads no revert state when the plan fails", async () => {
  const reason = `the digest ${targetDigest} of leads never deployed to vps`;
  vi.mocked(planRevert).mockResolvedValue({
    item: "revert",
    verdict: "fail",
    reason,
  });
  const ports = portsOf();

  expect(await runRevertPass(environment, observation, input, ports)).toEqual({
    action: "refused",
    reason,
  });
  expect(ports.reverted.revertState).not.toHaveBeenCalled();
  expect(ports.runner.run).not.toHaveBeenCalled();
  expect(ports.pullRequest.open).not.toHaveBeenCalled();
});

test("returns the revert pull request already open for the bump commit and runs no command again", async () => {
  const ports = portsOf();
  ports.reverted.revertState.mockResolvedValue({
    reverted: true,
    pullRequest: pullRequestLink,
  });

  expect(await runRevertPass(environment, observation, input, ports)).toEqual({
    action: "reverted",
    pullRequest: pullRequestLink,
    rejectedDigest: badDigest,
  });
  expect(ports.reverted.revertState).toHaveBeenCalledWith(
    repository,
    bumpCommit,
  );
  expect(ports.runner.run).not.toHaveBeenCalled();
  expect(ports.pullRequest.open).not.toHaveBeenCalled();
});

test("opens the pull request without running the revert again when the revert is committed but has no pull request", async () => {
  const ports = portsOf();
  ports.reverted.revertState.mockResolvedValue({ reverted: true });

  expect(await runRevertPass(environment, observation, input, ports)).toEqual({
    action: "reverted",
    pullRequest: pullRequestLink,
    rejectedDigest: badDigest,
  });
  expect(ports.runner.run).not.toHaveBeenCalled();
  expect(ports.pullRequest.open).toHaveBeenCalledWith(plan);
});

test("returns a failed result that names the revert, and keeps the revert commit, when opening the pull request throws", async () => {
  const ports = portsOf();
  ports.pullRequest.open.mockRejectedValue(new Error("gh: HTTP 502"));

  expect(await runRevertPass(environment, observation, input, ports)).toEqual({
    action: "failed",
    item: "revert",
    reason: `the revert of leads is committed in ${repository}, but its pull request did not open: gh: HTTP 502. The revert commit of ${bumpCommit} stays in place. To fix: run the revert pass again, which opens the pull request without running the revert again.`,
  });
  expect(ports.runner.run).toHaveBeenCalledTimes(1);
});

test("runs the plan command in the plan repository, then opens the revert pull request with the plan", async () => {
  const ports = portsOf();

  expect(await runRevertPass(environment, observation, input, ports)).toEqual({
    action: "reverted",
    pullRequest: pullRequestLink,
    rejectedDigest: badDigest,
  });
  expect(ports.runner.run).toHaveBeenCalledTimes(1);
  expect(ports.runner.run).toHaveBeenCalledWith(repository, plan.command);
  expect(ports.pullRequest.open).toHaveBeenCalledWith(plan);
});

test("aborts the revert and opens no pull request when the command fails, and names the revert item", async () => {
  const ports = portsOf();
  ports.runner.run
    .mockResolvedValueOnce({ code: 1, stderr: "CONFLICT" })
    .mockResolvedValueOnce({ code: 0, stderr: "" });

  expect(await runRevertPass(environment, observation, input, ports)).toEqual({
    action: "failed",
    item: "revert",
    reason: failureReason("CONFLICT"),
  });
  expect(ports.runner.run).toHaveBeenLastCalledWith(repository, [
    "git",
    "revert",
    "--abort",
  ]);
  expect(ports.pullRequest.open).not.toHaveBeenCalled();
});

test("aborts the revert and names the revert item when the command throws instead of failing", async () => {
  const ports = portsOf();
  ports.runner.run
    .mockRejectedValueOnce(new Error("spawn git ENOENT"))
    .mockResolvedValueOnce({ code: 0, stderr: "" });

  expect(await runRevertPass(environment, observation, input, ports)).toEqual({
    action: "failed",
    item: "revert",
    reason: failureReason("spawn git ENOENT"),
  });
  expect(ports.runner.run).toHaveBeenLastCalledWith(repository, [
    "git",
    "revert",
    "--abort",
  ]);
  expect(ports.pullRequest.open).not.toHaveBeenCalled();
});
