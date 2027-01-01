import { beforeEach, expect, test, vi } from "vitest";
import {
  dataCloneCommand,
  dataCommand,
  openbaoSnapshotRestoreCommand,
} from "./commands-backup-data.js";
import { mutateAction } from "./context.js";
import { actionsOf } from "./commands-infra-support.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import type { Runner } from "../runtime/index.js";
import { parseArgs } from "./flags.js";
import {
  kubectlRestoreObjectReader,
  openBaoDrillRecordReader,
  readOpenBaoRestore,
  refuseIfRestoreObjectsAbsent,
  runOnDemandBackup,
  type RestoreObjectReader,
} from "../cluster/index.js";
import { featureEnabled } from "../config/index.js";
import { judgeDrillRecord } from "../security/index.js";
import { print } from "./output.js";

vi.mock("./context.js");
vi.mock("../cluster/index.js");
vi.mock("./output.js");
vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));

const READ_FACTS = {
  environment: "nonprod",
  snapshotId: "2026-12-20T04-05-06Z",
  snapshotDate: "2026-12-20T04:05:06.000Z",
  ageHours: 8,
  drillDate: "2026-12-20T09:30:00Z",
  checks: [
    { name: "target", passed: true },
    { name: "manifest", passed: true },
    { name: "drill record", passed: true },
  ],
};

function madeUpReader(): RestoreObjectReader {
  return {
    hasNamespace: vi.fn(async () => true),
    hasServiceAccount: vi.fn(async () => true),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(mutateAction).mockResolvedValue(0);
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(refuseIfRestoreObjectsAbsent).mockResolvedValue(undefined);
  vi.mocked(openBaoDrillRecordReader).mockReturnValue({
    read: vi.fn(async () => undefined),
  });
  vi.mocked(readOpenBaoRestore).mockResolvedValue(READ_FACTS);
});

test("kore data backup refuses while database-backups is off, naming the flag, and starts nothing", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const repository = fakeRepository({ name: "vps" });
  const context = fakeContext({
    command: "data",
    action: "backup",
    repository,
  });
  await dataCommand(context);
  await expect(actionsOf().backup!(context, sharedRunner)).rejects.toThrow(
    "kore data backup is gated by the flag database-backups, which is off in vps, so no backup job was started. The flag turns on only through harness flag activate, after its live-run outcome is recorded",
  );
  expect(featureEnabled).toHaveBeenCalledWith(
    repository.environment,
    "database-backups",
  );
  expect(runOnDemandBackup).not.toHaveBeenCalled();
});

test("kore data backup runs one backup on demand through the repository and the runner", async () => {
  const context = fakeContext({ command: "data", action: "backup" });
  await dataCommand(context);
  await actionsOf().backup!(context, sharedRunner);
  expect(runOnDemandBackup).toHaveBeenCalledWith(
    context.repository,
    sharedRunner,
    {},
  );
});

test("kore data backup passes the service named by --service to the run", async () => {
  const context = fakeContext({
    command: "data",
    action: "backup",
    parsed: parseArgs(["--service", "leads"]),
  });
  await dataCommand(context);
  await actionsOf().backup!(context, sharedRunner);
  expect(runOnDemandBackup).toHaveBeenCalledWith(
    context.repository,
    sharedRunner,
    { service: "leads" },
  );
});

test("kore data backup prints the manifest facts with --json", async () => {
  const facts = {
    environment: "vps",
    job: "kore-backup-daily-manual-20261212093000",
    manifests: [],
  };
  vi.mocked(runOnDemandBackup).mockResolvedValue(facts);
  const context = fakeContext({
    command: "data",
    action: "backup",
    json: true,
  });
  await dataCommand(context);
  await actionsOf().backup!(context, sharedRunner);
  expect(print).toHaveBeenCalledWith(facts, true);
});

test("kore data backup refuses a --service with no name, and starts nothing", async () => {
  const context = fakeContext({
    command: "data",
    action: "backup",
    parsed: parseArgs(["--service"]),
  });
  await dataCommand(context);
  await expect(actionsOf().backup!(context, sharedRunner)).rejects.toThrow(
    "--service needs a service name: pass --service <name>, or drop --service to back up every service",
  );
  expect(runOnDemandBackup).not.toHaveBeenCalled();
});

test("kore data clone refuses, naming database-backups and the ticket that builds it", () => {
  expect(() => dataCloneCommand()).toThrow(
    "kore data clone is not built yet: it is gated by the flag database-backups and built by Clone a database from the live primary into a scratch database, never stored (https://github.com/corekraft/kore/issues/1657), so it refuses until then",
  );
});

test("the OpenBao snapshot restore refuses while openbao-restore-login is off, with the text from main naming openbao-snapshots and the ticket that builds it", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const context = fakeContext({
    command: "data",
    action: "openbao-restore",
  });
  await expect(
    openbaoSnapshotRestoreCommand(context, sharedRunner),
  ).rejects.toThrow(
    "the OpenBao snapshot restore is not built yet: it is gated by the flag openbao-snapshots and built by Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660), so it refuses until then",
  );
  expect(featureEnabled).toHaveBeenCalledWith(
    context.repository.environment,
    "openbao-restore-login",
  );
  expect(kubectlRestoreObjectReader).not.toHaveBeenCalled();
  expect(refuseIfRestoreObjectsAbsent).not.toHaveBeenCalled();
});

test("the OpenBao snapshot restore runs the read stage after the object precondition, prints the facts, then refuses while decryption and restore are not built", async () => {
  const reader = madeUpReader();
  const drillReader = { read: vi.fn(async () => undefined) };
  vi.mocked(openBaoDrillRecordReader).mockReturnValue(drillReader);
  const run = vi.fn();
  const runner = { run } as unknown as Runner;
  vi.mocked(kubectlRestoreObjectReader).mockReturnValue(reader);
  const context = fakeContext({
    command: "data",
    action: "openbao-restore",
    runner,
    repository: fakeRepository({
      name: "nonprod",
      kubeContext: "kore-nonprod",
    }),
  });
  await dataCommand(context);
  await expect(
    actionsOf()["openbao-restore"]!(context, runner),
  ).rejects.toThrow(
    "decryption and restore are not built yet: ticket Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660) builds them",
  );
  expect(featureEnabled).toHaveBeenCalledWith(
    context.repository.environment,
    "openbao-restore-login",
  );
  expect(kubectlRestoreObjectReader).toHaveBeenCalledWith(
    runner,
    "kore-nonprod",
  );
  expect(refuseIfRestoreObjectsAbsent).toHaveBeenCalledWith(reader);
  expect(openBaoDrillRecordReader).toHaveBeenCalledTimes(1);
  expect(readOpenBaoRestore).toHaveBeenCalledWith(
    context.repository,
    runner,
    expect.objectContaining({ overwriteData: false, inCluster: false }),
    drillReader,
    judgeDrillRecord,
  );
  expect(print).toHaveBeenCalledWith(READ_FACTS, false);
  expect(run).not.toHaveBeenCalled();
});

test("the OpenBao snapshot restore passes the refusal of the restore object precondition through and makes no OpenBao call", async () => {
  const reader = madeUpReader();
  const run = vi.fn();
  const runner = { run } as unknown as Runner;
  vi.mocked(kubectlRestoreObjectReader).mockReturnValue(reader);
  const refusal =
    "the namespace kore-backup is absent, so the OpenBao restore did not run; the flag database-backups creates it; a flag goes on only through harness flag activate, after its recorded proof; the restore stays refused until then";
  vi.mocked(refuseIfRestoreObjectsAbsent).mockRejectedValue(new Error(refusal));
  const context = fakeContext({
    command: "data",
    action: "openbao-restore",
    runner,
    repository: fakeRepository({
      name: "nonprod",
      kubeContext: "kore-nonprod",
    }),
  });
  await expect(openbaoSnapshotRestoreCommand(context, runner)).rejects.toThrow(
    refusal,
  );
  expect(run).not.toHaveBeenCalled();
});

test.each([
  [
    "clone",
    "kore data clone is not built yet: it is gated by the flag database-backups and built by Clone a database from the live primary into a scratch database, never stored (https://github.com/corekraft/kore/issues/1657), so it refuses until then",
  ],
  [
    "openbao-restore",
    "the OpenBao snapshot restore is not built yet: it is gated by the flag openbao-snapshots and built by Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660), so it refuses until then",
  ],
])(
  "kore data %s reaches its handler through the data command and refuses",
  async (action, refusal) => {
    vi.mocked(featureEnabled).mockReturnValue(false);
    await dataCommand(fakeContext({ command: "data", action }));
    await expect(
      actionsOf()[action]!(
        fakeContext({ command: "data", action }),
        sharedRunner,
      ),
    ).rejects.toThrow(refusal);
  },
);
