import { beforeEach, expect, test, vi } from "vitest";
import { exportRetainedData, restoreRetainedData } from "../cluster/index.js";
import {
  dataBackupCommand,
  dataCloneCommand,
  dataCommand,
  openbaoSnapshotRestoreCommand,
} from "./commands-backup-data.js";
import { actionsOf, flags, restoreCases } from "./commands-infra-support.js";
import { mutateAction } from "./context.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";

vi.mock("../cluster/index.js");
vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const repository = fakeRepository();
const runner = sharedRunner;

beforeEach(() => {
  flags({});
  vi.mocked(mutateAction).mockResolvedValue(0);
});

test("kore data backup refuses until #1649 builds it, naming database-backups", () => {
  expect(() => dataBackupCommand()).toThrow(
    "kore data backup is not built yet: it is gated by the flag database-backups and built by #1649, so it refuses until then",
  );
});

test("kore data clone refuses until #1657 builds it, naming database-backups", () => {
  expect(() => dataCloneCommand()).toThrow(
    "kore data clone is not built yet: it is gated by the flag database-backups and built by #1657, so it refuses until then",
  );
});

test("the OpenBao snapshot restore refuses until #1660 builds it, naming openbao-snapshots", () => {
  expect(() => openbaoSnapshotRestoreCommand()).toThrow(
    "the OpenBao snapshot restore is not built yet: it is gated by the flag openbao-snapshots and built by #1660, so it refuses until then",
  );
});

test("data backup, clone and openbao-restore reach their own handler, which refuses naming its flag and ticket", async () => {
  await dataCommand(fakeContext({ command: "data", action: "backup" }));
  await expect(actionsOf().backup!(fakeContext(), runner)).rejects.toThrow(
    "kore data backup is not built yet: it is gated by the flag database-backups and built by #1649",
  );
  await dataCommand(fakeContext({ command: "data", action: "clone" }));
  await expect(actionsOf().clone!(fakeContext(), runner)).rejects.toThrow(
    "kore data clone is not built yet: it is gated by the flag database-backups and built by #1657",
  );
  await dataCommand(
    fakeContext({ command: "data", action: "openbao-restore" }),
  );
  await expect(
    actionsOf()["openbao-restore"]!(fakeContext(), runner),
  ).rejects.toThrow(
    "the OpenBao snapshot restore is not built yet: it is gated by the flag openbao-snapshots and built by #1660",
  );
});

test.each([
  ["reads from the reference namespace by default", undefined, "reference"],
  ["reads from the --namespace it is given", "orders", "orders"],
])("data export %s", async (_title, namespace, expected) => {
  flags(namespace === undefined ? {} : { namespace });
  await dataCommand(fakeContext({ command: "data", action: "export" }));
  await actionsOf().export!(fakeContext(), runner);
  expect(exportRetainedData).toHaveBeenCalledWith(repository, runner, {
    namespace: expected,
  });
});

test("data restore refuses to run without the artifact it restores from", async () => {
  await dataCommand(fakeContext({ command: "data", action: "restore" }));
  await expect(actionsOf().restore!(fakeContext(), runner)).rejects.toThrow(
    "data restore requires --from <artifact file name in .kore/exports/<environment>>",
  );
  expect(restoreRetainedData).not.toHaveBeenCalled();
});

test.each(restoreCases)(
  "data restore %s",
  async (_title, flagValues, expected) => {
    flags(flagValues);
    await dataCommand(fakeContext({ command: "data", action: "restore" }));
    await actionsOf().restore!(fakeContext(), runner);
    const options = vi.mocked(restoreRetainedData).mock.calls[0]![2];
    expect(options).toStrictEqual(expected);
  },
);
