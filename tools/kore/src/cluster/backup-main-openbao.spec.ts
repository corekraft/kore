import { expect, test, vi } from "vitest";
import { backupMain, backupProgram } from "./backup-main.js";
import {
  openbaoSnapshotWiringOf,
  runOpenBaoSnapshotFromFlags,
} from "./backup-openbao-wiring.js";
import { fakeRunner } from "./cluster-support.js";

vi.mock("./backup-openbao-wiring.js");

const NOW = new Date("2026-11-23T04:05:06.000Z");
const RECIPIENTS = ["age1vps", "age1recovery"];
const SNAPSHOT_OUTCOME = {
  object: "vps/openbao/openbao/raft/x.snap.age",
  manifest: "vps/openbao/openbao/raft/x.snap.age.manifest.json",
};

const openbaoArgv = [
  "--environment",
  "vps",
  "--namespace",
  "openbao",
  "--cluster",
  "openbao",
  "--recipient",
  "age1vps",
  "--recipient",
  "age1recovery",
  "--seal-key-id",
  "kore-vps-static-seal-1",
  "--mode",
  "openbao-snapshot",
];

test("with openbao-snapshots on, the openbao-snapshot mode runs the snapshot with its flags and returns its outcome", async () => {
  vi.mocked(runOpenBaoSnapshotFromFlags).mockResolvedValue(SNAPSHOT_OUTCOME);
  const runner = fakeRunner().runner;
  await expect(
    backupProgram({
      argv: openbaoArgv,
      env: {},
      runner,
      now: NOW,
      openbaoSnapshot: { features: { "openbao-snapshots": true } },
    }),
  ).resolves.toEqual(SNAPSHOT_OUTCOME);
  expect(runOpenBaoSnapshotFromFlags).toHaveBeenCalledWith(
    expect.objectContaining({ env: {}, runner, now: NOW }),
    expect.objectContaining({
      environment: "vps",
      namespace: "openbao",
      cluster: "openbao",
      "seal-key-id": "kore-vps-static-seal-1",
      recipient: RECIPIENTS,
    }),
  );
});

test("with openbao-snapshots off, the openbao-snapshot mode refuses before anything runs, even when the features are handed in", async () => {
  await expect(
    backupProgram({
      argv: openbaoArgv,
      env: {},
      runner: fakeRunner().runner,
      now: NOW,
      openbaoSnapshot: { features: { "openbao-snapshots": false } },
    }),
  ).rejects.toThrow(
    "kore-backup --mode openbao-snapshot is not built yet: it is gated by the flag openbao-snapshots and built by #1659, so it refuses until then",
  );
  expect(runOpenBaoSnapshotFromFlags).not.toHaveBeenCalled();
});

test("the entry point reads the environment's features for the openbao-snapshot mode, then runs the snapshot where the flag is on", async () => {
  vi.mocked(openbaoSnapshotWiringOf).mockResolvedValue({
    features: { "openbao-snapshots": true },
  });
  vi.mocked(runOpenBaoSnapshotFromFlags).mockResolvedValue(SNAPSHOT_OUTCOME);
  await expect(
    backupMain({
      argv: openbaoArgv,
      env: {},
      runner: fakeRunner().runner,
      now: NOW,
    }),
  ).resolves.toEqual(SNAPSHOT_OUTCOME);
  expect(openbaoSnapshotWiringOf).toHaveBeenCalledWith(
    expect.objectContaining({ mode: "openbao-snapshot", environment: "vps" }),
  );
});
