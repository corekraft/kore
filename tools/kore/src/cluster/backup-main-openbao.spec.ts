import { expect, test, vi } from "vitest";
import { backupMain, backupProgram } from "./backup-main.js";
import { runOpenBaoSnapshotFromFlags } from "./backup-openbao-wiring.js";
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
  "--openbao-snapshots",
  "on",
  "--mode",
  "openbao-snapshot",
];

test("the openbao-snapshot mode runs the snapshot with the flag state and names it passes, and returns its outcome", async () => {
  vi.mocked(runOpenBaoSnapshotFromFlags).mockResolvedValue(SNAPSHOT_OUTCOME);
  const runner = fakeRunner().runner;
  await expect(
    backupProgram({ argv: openbaoArgv, env: {}, runner, now: NOW }),
  ).resolves.toEqual(SNAPSHOT_OUTCOME);
  expect(runOpenBaoSnapshotFromFlags).toHaveBeenCalledWith(
    expect.objectContaining({ env: {}, runner, now: NOW }),
    expect.objectContaining({
      environment: "vps",
      namespace: "openbao",
      cluster: "openbao",
      "seal-key-id": "kore-vps-static-seal-1",
      "openbao-snapshots": "on",
      recipient: RECIPIENTS,
    }),
  );
});

test("the entry point runs the openbao-snapshot mode from its arguments alone, and reads no environment", async () => {
  vi.mocked(runOpenBaoSnapshotFromFlags).mockResolvedValue(SNAPSHOT_OUTCOME);
  await expect(
    backupMain({
      argv: openbaoArgv,
      env: {},
      runner: fakeRunner().runner,
      now: NOW,
    }),
  ).resolves.toEqual(SNAPSHOT_OUTCOME);
  expect(runOpenBaoSnapshotFromFlags).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ "openbao-snapshots": "on" }),
  );
});
