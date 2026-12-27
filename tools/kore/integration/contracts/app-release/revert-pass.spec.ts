import { expect, test, vi } from "vitest";
import {
  runRevertPass,
  type RevertPlan,
} from "../../../src/app-release/index.js";
import { RecordingRunner, type RunResult } from "../../../src/runtime/index.js";

const repository = "corekraft/leads-app";
const bumpCommit = "c".repeat(40);
const badDigest = `sha256:${"a".repeat(64)}`;
const targetDigest = `sha256:${"b".repeat(64)}`;
const pullRequestLink = "https://github.com/corekraft/leads-app/pull/9";
const bumpedAt = new Date("2026-12-18T10:00:00Z");
const environment = { features: { "app-delivery-revert": true } };
const done: RunResult = { stdout: "", stderr: "", code: 0 };
const failed: RunResult = { stdout: "", stderr: "CONFLICT", code: 1 };
const unhealthy = { synced: false, healthy: false };
const healthy = { synced: true, healthy: true };

const record = {
  metadata: { name: "leads" },
  spec: {
    commit: "d".repeat(40),
    revertWindowMinutes: 15,
    components: {
      frontend: {
        digest: badDigest,
        attestation: `registry.example.com/leads@${badDigest}`,
        rejected: [],
      },
    },
  },
};
const rejectedRecord = {
  ...record,
  spec: {
    ...record.spec,
    components: {
      frontend: { ...record.spec.components.frontend, rejected: [badDigest] },
    },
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

function observationAt(minutes: number) {
  return {
    app: record,
    bumpedAt,
    now: new Date(bumpedAt.getTime() + minutes * 60_000),
  };
}

function portsWith(
  runner: RecordingRunner,
  options: {
    status?: { synced: boolean; healthy: boolean };
    ran?: string[];
    rejected?: string[];
  } = {},
) {
  const opened: RevertPlan[] = [];
  const ports = {
    applicationStatus: {
      status: vi.fn(async () => options.status ?? unhealthy),
    },
    ranOnVps: {
      ranOnVpsDigests: vi.fn(async () => options.ran ?? [targetDigest]),
    },
    verified: { verifiedDigests: vi.fn(async () => [targetDigest]) },
    rejected: {
      rejectedDigests: vi.fn(async () => options.rejected ?? []),
    },
    reverted: {
      revertState: vi.fn(async () =>
        opened.length > 0
          ? { reverted: true as const, pullRequest: pullRequestLink }
          : { reverted: false as const },
      ),
    },
    runner: {
      run: vi.fn(async (cwd: string, command: readonly string[]) => {
        const [program = "", ...args] = command;
        const { code, stderr } = await runner.run(program, args, { cwd });
        return { code, stderr };
      }),
    },
    pullRequest: {
      open: vi.fn(async (plan: RevertPlan) => {
        opened.push(plan);
        return pullRequestLink;
      }),
    },
  };
  return { ports, opened };
}

test("reverts an unhealthy Application after its window, opens the revert pull request and rejects the bad digest", async () => {
  const runner = new RecordingRunner([done]);
  const { ports, opened } = portsWith(runner);

  expect(
    await runRevertPass(environment, observationAt(20), input, ports),
  ).toEqual({
    action: "reverted",
    pullRequest: pullRequestLink,
    rejectedDigest: badDigest,
  });
  expect(runner.calls).toEqual([
    {
      command: "git",
      args: ["revert", "--no-edit", bumpCommit],
      options: { cwd: repository },
    },
  ]);
  expect(opened).toEqual([
    {
      repository,
      command: ["git", "revert", "--no-edit", bumpCommit],
      record: rejectedRecord,
    },
  ]);
  expect(JSON.stringify(opened)).not.toMatch(/migration/i);
});

test("leaves a healthy Application alone, with no revert and no pull request", async () => {
  const runner = new RecordingRunner([]);
  const { ports, opened } = portsWith(runner, { status: healthy });

  expect(
    await runRevertPass(environment, observationAt(20), input, ports),
  ).toEqual({
    action: "healthy",
    reason:
      "leads is Synced and Healthy in Argo CD, so the bump needs no revert.",
  });
  expect(runner.calls).toEqual([]);
  expect(opened).toEqual([]);
});

test("waits for an unhealthy Application before its window ends, and reverts nothing", async () => {
  const runner = new RecordingRunner([]);
  const { ports, opened } = portsWith(runner);

  expect(
    await runRevertPass(environment, observationAt(5), input, ports),
  ).toEqual({
    action: "wait",
    reason:
      "leads is not Synced and Healthy in Argo CD yet, and its 15 minute revert window has not ended, so the revert watch waits.",
  });
  expect(runner.calls).toEqual([]);
  expect(opened).toEqual([]);
});

test("refuses a revert to a rejected digest, with the reason, and runs no command", async () => {
  const runner = new RecordingRunner([]);
  const { ports, opened } = portsWith(runner, { rejected: [targetDigest] });

  expect(
    await runRevertPass(environment, observationAt(20), input, ports),
  ).toEqual({
    action: "refused",
    reason: `the digest ${targetDigest} of leads is rejected, so a revert cannot return leads to it. To fix: revert to a digest that ran on vps, was verified and is not rejected, or publish leads again from a new commit, which gets a new digest.`,
  });
  expect(runner.calls).toEqual([]);
  expect(opened).toEqual([]);
});

test("refuses a revert to a digest that never ran on vps, with the reason, and runs no command", async () => {
  const runner = new RecordingRunner([]);
  const { ports, opened } = portsWith(runner, { ran: [] });

  expect(
    await runRevertPass(environment, observationAt(20), input, ports),
  ).toEqual({
    action: "refused",
    reason: `the digest ${targetDigest} of leads never deployed to vps, so a revert cannot return leads to it. To fix: revert to a digest that already ran on vps, or publish leads again from a new commit and let it run on vps first.`,
  });
  expect(runner.calls).toEqual([]);
  expect(opened).toEqual([]);
});

test("does not run the command again for the same bump commit on a second run", async () => {
  const runner = new RecordingRunner([done]);
  const { ports, opened } = portsWith(runner);

  await runRevertPass(environment, observationAt(20), input, ports);
  expect(
    await runRevertPass(environment, observationAt(20), input, ports),
  ).toEqual({
    action: "reverted",
    pullRequest: pullRequestLink,
    rejectedDigest: badDigest,
  });
  expect(runner.calls).toHaveLength(1);
  expect(opened).toHaveLength(1);
});

test("aborts a failed revert, opens no pull request and names the revert item", async () => {
  const runner = new RecordingRunner([failed, done]);
  const { ports, opened } = portsWith(runner);

  expect(
    await runRevertPass(environment, observationAt(20), input, ports),
  ).toEqual({
    action: "failed",
    item: "revert",
    reason: `the revert of leads failed at git revert --no-edit ${bumpCommit} in ${repository}: CONFLICT. git revert --abort ran. To fix: check ${repository} for a half-done revert of ${bumpCommit}, resolve it by hand, then run the revert pass again.`,
  });
  expect(runner.calls.map((call) => call.args)).toEqual([
    ["revert", "--no-edit", bumpCommit],
    ["revert", "--abort"],
  ]);
  expect(opened).toEqual([]);
});

test("calls no port and names the flag while app-delivery-revert is off", async () => {
  const runner = new RecordingRunner([]);
  const { ports, opened } = portsWith(runner);

  expect(
    await runRevertPass({ features: {} }, observationAt(20), input, ports),
  ).toEqual({
    action: "refused",
    reason:
      "the revert pass refused the revert of leads, because the flag app-delivery-revert is off. To fix: app-delivery-revert must be on in this environment, which only harness flag activate sets after a recorded live-run outcome.",
  });
  expect(ports.applicationStatus.status).not.toHaveBeenCalled();
  expect(ports.ranOnVps.ranOnVpsDigests).not.toHaveBeenCalled();
  expect(ports.reverted.revertState).not.toHaveBeenCalled();
  expect(ports.runner.run).not.toHaveBeenCalled();
  expect(ports.pullRequest.open).not.toHaveBeenCalled();
  expect(opened).toEqual([]);
});
