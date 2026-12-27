import { beforeEach, expect, test, vi } from "vitest";
import {
  dataCloneCommand,
  dataCommand,
  openbaoSnapshotRestoreCommand,
} from "./commands-backup-data.js";
import { mutateAction } from "./context.js";
import { actionsOf } from "./commands-infra-support.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { parseArgs } from "./flags.js";
import { restoreOpenBaoSnapshot, runOnDemandBackup } from "../cluster/index.js";
import { featureEnabled } from "../config/index.js";
import { print } from "./output.js";

vi.mock("./context.js");
vi.mock("../cluster/index.js");
vi.mock("./output.js");
vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(mutateAction).mockResolvedValue(0);
  vi.mocked(featureEnabled).mockReturnValue(true);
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

test("the OpenBao snapshot restore with openbao-snapshots off refuses with the same output as before, and reads nothing", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const context = fakeContext({ command: "data", action: "openbao-restore" });
  await expect(
    openbaoSnapshotRestoreCommand(context, sharedRunner),
  ).rejects.toThrow(
    new Error(
      "the OpenBao snapshot restore is not built yet: it is gated by the flag openbao-snapshots and built by Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660), so it refuses until then",
    ),
  );
  expect(restoreOpenBaoSnapshot).not.toHaveBeenCalled();
});

test("the OpenBao snapshot restore with openbao-snapshots on restores through the repository and the runner, and prints the result", async () => {
  const result = {
    restored: true as const,
    source: "target" as const,
    object: "vps/openbao/openbao/raft/2026-12-27T04-05-06Z.snap.age",
    sha256: "a".repeat(64),
    proven: false as const,
    unproven:
      "the restore into a self-initialised instance is proven only in the rebuild drill",
    rule: "apply no setup of an OpenBao store before the restore",
  };
  vi.mocked(restoreOpenBaoSnapshot).mockResolvedValue(result);
  const context = fakeContext({
    command: "data",
    action: "openbao-restore",
    json: true,
  });
  await openbaoSnapshotRestoreCommand(context, sharedRunner);
  expect(restoreOpenBaoSnapshot).toHaveBeenCalledWith(
    context.repository,
    sharedRunner,
    expect.objectContaining({ overwriteData: false, yes: false }),
    undefined,
  );
  expect(print).toHaveBeenCalledWith(result, true);
});

test.each([
  [
    "clone",
    "kore data clone is not built yet: it is gated by the flag database-backups and built by Clone a database from the live primary into a scratch database, never stored (https://github.com/corekraft/kore/issues/1657), so it refuses until then",
  ],
])(
  "kore data %s reaches its handler through the data command and refuses",
  async (action, refusal) => {
    await dataCommand(fakeContext({ command: "data", action }));
    await expect(
      actionsOf()[action]!(fakeContext(), sharedRunner),
    ).rejects.toThrow(refusal);
  },
);
