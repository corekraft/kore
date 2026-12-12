import { beforeEach, expect, test, vi } from "vitest";
import {
  dataBackupCommand,
  dataCommand,
  openbaoSnapshotRestoreCommand,
} from "./commands-backup-data.js";
import { mutateAction } from "./context.js";
import { actionsOf, flags } from "./commands-infra-support.js";
import { fakeContext, fakeRepository, sharedRunner } from "./cli-support.js";
import { cloneDatabase, cloneGateMessage } from "../cluster/index.js";
import { databaseBackupsFlag, featureEnabled } from "../config/index.js";

vi.mock("./context.js");
vi.mock("./flags.js");
vi.mock("./output.js");
vi.mock("../cluster/index.js");
vi.mock("../config/index.js");

beforeEach(() => {
  vi.mocked(mutateAction).mockResolvedValue(0);
});

const cloneFlags = {
  namespace: "golden-path--vps",
  cluster: "pg-main",
  database: "app",
  "ceiling-bytes": "1000000",
};

const backupsOn = fakeRepository({ features: { "database-backups": true } });

test("kore data backup refuses, naming database-backups and the ticket that builds it", () => {
  expect(() => dataBackupCommand()).toThrow(
    "kore data backup is not built yet: it is gated by the flag database-backups and built by Take a backup on demand with kore data backup (https://github.com/corekraft/kore/issues/1649), so it refuses until then",
  );
});

test("the OpenBao snapshot restore refuses, naming openbao-snapshots and the ticket that builds it", () => {
  expect(() => openbaoSnapshotRestoreCommand()).toThrow(
    "the OpenBao snapshot restore is not built yet: it is gated by the flag openbao-snapshots and built by Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660), so it refuses until then",
  );
});

test.each([
  [
    "backup",
    "kore data backup is not built yet: it is gated by the flag database-backups and built by Take a backup on demand with kore data backup (https://github.com/corekraft/kore/issues/1649), so it refuses until then",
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

test("kore data clone refuses while database-backups is off, with the library's refusal text, before it reads the cluster", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(cloneGateMessage).mockReturnValue(
    "the library's clone refusal names database-backups",
  );
  flags(cloneFlags);
  await dataCommand(fakeContext({ command: "data", action: "clone" }));

  await expect(actionsOf().clone!(fakeContext(), sharedRunner)).rejects.toThrow(
    "the library's clone refusal names database-backups",
  );
  expect(featureEnabled).toHaveBeenCalledWith(
    expect.anything(),
    databaseBackupsFlag,
  );
  expect(cloneGateMessage).toHaveBeenCalledWith("local");
  expect(cloneDatabase).not.toHaveBeenCalled();
});

test("kore data clone accepts a ceiling of the largest safe integer, Number.MAX_SAFE_INTEGER", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  flags({ ...cloneFlags, "ceiling-bytes": "9007199254740991" });
  await dataCommand(
    fakeContext({ command: "data", action: "clone", repository: backupsOn }),
  );

  await actionsOf().clone!(fakeContext(), sharedRunner);

  expect(cloneDatabase).toHaveBeenCalledWith(
    expect.anything(),
    sharedRunner,
    expect.objectContaining({ ceilingBytes: 9007199254740991 }),
  );
});

test("kore data clone refuses a ceiling above the largest safe integer, naming that largest value, before it reads the cluster", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  flags({ ...cloneFlags, "ceiling-bytes": "9007199254740993" });
  await dataCommand(
    fakeContext({ command: "data", action: "clone", repository: backupsOn }),
  );

  await expect(actionsOf().clone!(fakeContext(), sharedRunner)).rejects.toThrow(
    '--ceiling-bytes must be a whole number of bytes no larger than 9007199254740991, not "9007199254740993"',
  );
  expect(cloneDatabase).not.toHaveBeenCalled();
});

test("kore data clone copies the named database with the ceiling its flags give", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  flags(cloneFlags);
  await dataCommand(
    fakeContext({ command: "data", action: "clone", repository: backupsOn }),
  );

  await actionsOf().clone!(fakeContext(), sharedRunner);

  expect(cloneDatabase).toHaveBeenCalledWith(expect.anything(), sharedRunner, {
    namespace: "golden-path--vps",
    cluster: "pg-main",
    database: "app",
    ceilingBytes: 1000000,
  });
});

test("kore data clone refuses without --ceiling-bytes, naming the flag, before it reads the cluster", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  flags({ namespace: "golden-path--vps", cluster: "pg-main", database: "app" });
  await dataCommand(
    fakeContext({ command: "data", action: "clone", repository: backupsOn }),
  );

  await expect(actionsOf().clone!(fakeContext(), sharedRunner)).rejects.toThrow(
    "data clone requires --ceiling-bytes <bytes>",
  );
  expect(cloneDatabase).not.toHaveBeenCalled();
});

test("kore data clone refuses a ceiling that is not a whole number of bytes", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  flags({ ...cloneFlags, "ceiling-bytes": "2G" });
  await dataCommand(
    fakeContext({ command: "data", action: "clone", repository: backupsOn }),
  );

  await expect(actionsOf().clone!(fakeContext(), sharedRunner)).rejects.toThrow(
    '--ceiling-bytes must be a whole number of bytes, not "2G"',
  );
  expect(cloneDatabase).not.toHaveBeenCalled();
});

test("kore data clone refuses without --namespace, naming the flag", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  flags({ cluster: "pg-main", database: "app", "ceiling-bytes": "1000000" });
  await dataCommand(
    fakeContext({ command: "data", action: "clone", repository: backupsOn }),
  );

  await expect(actionsOf().clone!(fakeContext(), sharedRunner)).rejects.toThrow(
    "data clone requires --namespace <value>",
  );
  expect(cloneDatabase).not.toHaveBeenCalled();
});

test.each([
  ["namespace", "the Kubernetes namespace that holds the source cluster"],
  [
    "cluster",
    "the name of the CloudNativePG cluster that holds the source database",
  ],
  ["database", "the database to copy"],
])(
  "kore data clone refuses without --%s, and its hint says %s",
  async (name, hint) => {
    vi.mocked(featureEnabled).mockReturnValue(true);
    flags({ ...cloneFlags, [name]: undefined });
    await dataCommand(
      fakeContext({ command: "data", action: "clone", repository: backupsOn }),
    );

    await expect(
      actionsOf().clone!(fakeContext(), sharedRunner),
    ).rejects.toThrow(`data clone requires --${name} <value>, ${hint}`);
    expect(cloneDatabase).not.toHaveBeenCalled();
  },
);
