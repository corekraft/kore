import { beforeEach, expect, test, vi } from "vitest";
import {
  dataCloneCommand,
  dataCommand,
  openbaoSnapshotRestoreCommand,
} from "./commands-backup-data.js";
import { mutateAction } from "./context.js";
import { actionsOf } from "./commands-infra-support.js";
import { fakeContext, sharedRunner } from "./cli-support.js";
import { parseArgs } from "./flags.js";
import { runOnDemandBackup } from "../cluster/index.js";
import { print } from "./output.js";

vi.mock("./context.js");
vi.mock("../cluster/index.js");
vi.mock("./output.js");

beforeEach(() => {
  vi.mocked(mutateAction).mockResolvedValue(0);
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

test("the OpenBao snapshot restore refuses, naming openbao-snapshots and the ticket that builds it", () => {
  expect(() => openbaoSnapshotRestoreCommand()).toThrow(
    "the OpenBao snapshot restore is not built yet: it is gated by the flag openbao-snapshots and built by Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660), so it refuses until then",
  );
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
    await dataCommand(fakeContext({ command: "data", action }));
    await expect(
      actionsOf()[action]!(fakeContext(), sharedRunner),
    ).rejects.toThrow(refusal);
  },
);
