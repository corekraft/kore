import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { assertExpectedCluster } from "./cluster.js";
import type { BackupManifest } from "./backup-manifest.js";
import { decryptBackup } from "./backup-restore.js";
import {
  checkTargetRestore,
  type CheckedRestore,
} from "./restore-target-checks.js";
import { pullBackup } from "./restore-target-pull.js";
import {
  databaseState,
  loadDump,
  serverMajor,
} from "./restore-target-server.js";
import { restoreFromTarget } from "./restore-target.js";
import { targetPrimary } from "./restore.js";

vi.mock("./cluster.js", () => ({ assertExpectedCluster: vi.fn() }));
vi.mock("./backup-restore.js", () => ({ decryptBackup: vi.fn() }));
vi.mock("./restore-target-checks.js", () => ({
  checkTargetRestore: vi.fn(),
}));
vi.mock("./restore-target-pull.js", () => ({ pullBackup: vi.fn() }));
vi.mock("./restore-target-server.js", () => ({
  databaseState: vi.fn(),
  loadDump: vi.fn(),
  serverMajor: vi.fn(),
}));
vi.mock("./restore.js", () => ({ targetPrimary: vi.fn() }));

const OBJECT = "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age";
const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
const PLAIN = "CREATE TABLE t (id int);\n";
const IDENTITY = "/keys/controller.txt";
const MANIFEST = {
  contents: {
    namespace: "golden-path",
    cluster: "pg-main",
    database: "app",
  },
} as unknown as BackupManifest;
const CHECKED = {
  object: {
    object: OBJECT,
    environment: "vps",
    namespace: "golden-path",
    cluster: "pg-main",
    database: "app",
  },
  identity: IDENTITY,
  target: {},
} as unknown as CheckedRestore;
const SIGNED = { key: OBJECT, bytes: "{}", signature: undefined };
const CELL = {
  namespace: "golden-path",
  primary: "pg-main-1",
  cluster: "pg-main",
};
const REPOSITORY = {
  root: "/repo",
  environment: { name: "vps" },
} as unknown as Repository;

function runner() {
  const run = vi.fn(async () => ({ stdout: PLAIN, stderr: "", code: 0 }));
  return { run, runner: { run } as unknown as Runner };
}

function options(overrides: { into?: string } = {}) {
  return {
    from: OBJECT,
    identity: IDENTITY,
    overwriteData: false,
    yes: false,
    inCluster: false,
    ...overrides,
  };
}

function arrange(tables: number, exists: boolean = true) {
  vi.mocked(checkTargetRestore).mockReturnValue(CHECKED);
  vi.mocked(pullBackup).mockResolvedValue({
    manifest: MANIFEST,
    signed: SIGNED,
    ciphertext: CIPHER,
  });
  vi.mocked(targetPrimary).mockResolvedValue("pg-main-1");
  vi.mocked(databaseState).mockResolvedValue({ exists, tables });
  vi.mocked(serverMajor).mockResolvedValue(17);
  vi.mocked(decryptBackup).mockImplementation(
    async (_signed, _request, _major, _ciphertext, decrypt) =>
      await decrypt(CIPHER),
  );
}

test("a backup from another PostgreSQL major is refused by the decrypt, and nothing is run or loaded", async () => {
  arrange(0);
  const refusal =
    "the backup was taken from PostgreSQL 16 and this server is 17; restore needs the same major, so nothing was decrypted";
  vi.mocked(decryptBackup).mockRejectedValue(new Error(refusal));
  const { run, runner: fake } = runner();
  await expect(restoreFromTarget(REPOSITORY, fake, options())).rejects.toThrow(
    refusal,
  );
  expect(run).not.toHaveBeenCalled();
  expect(loadDump).not.toHaveBeenCalled();
});

test("a decrypt that refuses a manifest that changed runs no age and loads nothing", async () => {
  arrange(0);
  vi.mocked(decryptBackup).mockRejectedValue(
    new Error(
      "the manifest changed after it was signed; nothing was decrypted",
    ),
  );
  const { run, runner: fake } = runner();
  await expect(restoreFromTarget(REPOSITORY, fake, options())).rejects.toThrow(
    "the manifest changed after it was signed",
  );
  expect(run).not.toHaveBeenCalled();
  expect(loadDump).not.toHaveBeenCalled();
});

test("a service path does not name the namespace, so a taken scratch name is refused after the manifest is read and before anything is decrypted", async () => {
  arrange(0);
  vi.mocked(checkTargetRestore).mockReturnValue({
    ...CHECKED,
    object: { object: "service-key", service: "flagger", database: "pg-main" },
  } as unknown as CheckedRestore);
  const { runner: fake } = runner();
  await expect(
    restoreFromTarget(REPOSITORY, fake, options({ into: "app_drill" })),
  ).rejects.toThrow(
    '--into "app_drill" names a database that already exists in pg-main',
  );
  expect(pullBackup).toHaveBeenCalledWith(
    REPOSITORY,
    fake,
    expect.objectContaining({
      object: expect.objectContaining({ service: "flagger" }),
    }),
  );
  expect(vi.mocked(pullBackup).mock.invocationCallOrder[0]!).toBeLessThan(
    vi.mocked(databaseState).mock.invocationCallOrder[0]!,
  );
  expect(databaseState).toHaveBeenCalledTimes(1);
  expect(databaseState).toHaveBeenCalledWith(
    REPOSITORY,
    fake,
    CELL,
    "app_drill",
  );
  expect(assertExpectedCluster).toHaveBeenCalledWith(REPOSITORY, fake);
  expect(decryptBackup).not.toHaveBeenCalled();
});
