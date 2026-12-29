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

function options(
  overrides: { into?: string; overwriteData?: boolean; yes?: boolean } = {},
) {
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

test("a restore checks the request, pulls the backup, decrypts it with the identity, and loads it into the live database", async () => {
  arrange(0);
  const { run, runner: fake } = runner();
  expect(await restoreFromTarget(REPOSITORY, fake, options())).toEqual({
    restored: true,
    source: "target",
    object: OBJECT,
    cluster: "pg-main",
    database: "app",
  });
  expect(checkTargetRestore).toHaveBeenCalledWith(REPOSITORY, options());
  expect(pullBackup).toHaveBeenCalledWith(REPOSITORY, fake, CHECKED);
  expect(assertExpectedCluster).toHaveBeenCalledWith(REPOSITORY, fake);
  expect(targetPrimary).toHaveBeenCalledWith(
    REPOSITORY,
    fake,
    "golden-path",
    "pg-main",
  );
  expect(run).toHaveBeenCalledWith(
    "age",
    ["--decrypt", "--identity", IDENTITY],
    {
      capture: true,
      input: CIPHER,
    },
  );
  expect(loadDump).toHaveBeenCalledWith(REPOSITORY, fake, CELL, "app", {
    create: false,
    replace: false,
    plaintext: PLAIN,
  });
});

test("the PostgreSQL major is read before the backup is decrypted, so a mismatch is refused first", async () => {
  arrange(0);
  const order: string[] = [];
  vi.mocked(serverMajor).mockImplementation(async () => {
    order.push("major");
    return 17;
  });
  vi.mocked(decryptBackup).mockImplementation(
    async (_s, _r, major, _c, decrypt) => {
      order.push(`decrypt:${major}`);
      return await decrypt(CIPHER);
    },
  );
  await restoreFromTarget(REPOSITORY, runner().runner, options());
  expect(order).toEqual(["major", "decrypt:17"]);
  expect(decryptBackup).toHaveBeenCalledWith(
    SIGNED,
    { environment: "vps", database: "app" },
    17,
    CIPHER,
    expect.any(Function),
  );
});

test("a non-empty database is refused without --overwrite-data, before anything is decrypted or loaded", async () => {
  arrange(3);
  const { run, runner: fake } = runner();
  await expect(restoreFromTarget(REPOSITORY, fake, options())).rejects.toThrow(
    "database app in pg-main is not empty (3 tables); restore targets a fresh database. Repeat with --overwrite-data --yes to replace it",
  );
  expect(decryptBackup).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
  expect(loadDump).not.toHaveBeenCalled();
});

test("with the opt-ins, a non-empty database is replaced: the load recreates its schema first", async () => {
  arrange(3);
  const { runner: fake } = runner();
  await restoreFromTarget(
    REPOSITORY,
    fake,
    options({ overwriteData: true, yes: true }),
  );
  expect(loadDump).toHaveBeenCalledWith(REPOSITORY, fake, CELL, "app", {
    create: false,
    replace: true,
    plaintext: PLAIN,
  });
});

test("a scratch database that does not exist yet is created beside the live one, and the live one is not loaded", async () => {
  arrange(0, false);
  const { runner: fake } = runner();
  const outcome = await restoreFromTarget(
    REPOSITORY,
    fake,
    options({ into: "app_drill" }),
  );
  expect(databaseState).toHaveBeenCalledWith(
    REPOSITORY,
    fake,
    CELL,
    "app_drill",
  );
  expect(loadDump).toHaveBeenCalledWith(REPOSITORY, fake, CELL, "app_drill", {
    create: true,
    replace: false,
    plaintext: PLAIN,
  });
  expect(outcome.database).toBe("app_drill");
});

test("a new scratch name is checked for existence before the backup is pulled, then created beside the live database", async () => {
  arrange(0, false);
  const { runner: fake } = runner();
  await restoreFromTarget(REPOSITORY, fake, options({ into: "app_drill" }));
  const probe = vi.mocked(databaseState).mock.invocationCallOrder[0]!;
  expect(probe).toBeLessThan(
    vi.mocked(pullBackup).mock.invocationCallOrder[0]!,
  );
  expect(vi.mocked(databaseState).mock.calls[0]).toEqual([
    REPOSITORY,
    fake,
    CELL,
    "app_drill",
  ]);
  expect(loadDump).toHaveBeenCalledWith(REPOSITORY, fake, CELL, "app_drill", {
    create: true,
    replace: false,
    plaintext: PLAIN,
  });
});

const OPT_INS: [string, { overwriteData?: boolean; yes?: boolean }][] = [
  ["no opt-in", {}],
  ["--overwrite-data", { overwriteData: true }],
  ["--overwrite-data --yes", { overwriteData: true, yes: true }],
];

test.each(
  ["postgres", "analytics"].flatMap((into) =>
    OPT_INS.map(([label, opts]) => [into, label, opts] as const),
  ),
)(
  "--into %s, a database that already exists, is refused under %s: nothing is pulled, decrypted, dropped, created or loaded",
  async (into, _label, opts) => {
    arrange(3, true);
    const { run, runner: fake } = runner();
    await expect(
      restoreFromTarget(REPOSITORY, fake, options({ into, ...opts })),
    ).rejects.toThrow(
      `--into "${into}" names a database that already exists in pg-main`,
    );
    expect(databaseState).toHaveBeenCalledWith(REPOSITORY, fake, CELL, into);
    expect(pullBackup).not.toHaveBeenCalled();
    expect(decryptBackup).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(loadDump).not.toHaveBeenCalled();
  },
);

test("a scratch name that appears between the check and the load is refused before anything is decrypted or loaded", async () => {
  arrange(0, false);
  vi.mocked(databaseState)
    .mockResolvedValueOnce({ exists: false, tables: 0 })
    .mockResolvedValueOnce({ exists: true, tables: 0 });
  const { runner: fake } = runner();
  await expect(
    restoreFromTarget(REPOSITORY, fake, options({ into: "app_drill" })),
  ).rejects.toThrow(
    '--into "app_drill" names a database that already exists in pg-main',
  );
  expect(decryptBackup).not.toHaveBeenCalled();
  expect(loadDump).not.toHaveBeenCalled();
});

test("a live database that is missing is never created: without --into the restore refuses, naming the fix, before anything is decrypted", async () => {
  arrange(0, false);
  const { run, runner: fake } = runner();
  await expect(restoreFromTarget(REPOSITORY, fake, options())).rejects.toThrow(
    "database app does not exist in pg-main; CloudNativePG creates it when the cluster bootstraps, so let the cluster finish bootstrapping, or pass --into <scratch name>",
  );
  expect(loadDump).not.toHaveBeenCalled();
  expect(decryptBackup).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("a pull that is refused stops the restore before the cluster is touched or anything is decrypted", async () => {
  arrange(0);
  vi.mocked(pullBackup).mockRejectedValue(new Error("NoSuchKey"));
  const { run, runner: fake } = runner();
  await expect(restoreFromTarget(REPOSITORY, fake, options())).rejects.toThrow(
    "NoSuchKey",
  );
  expect(assertExpectedCluster).not.toHaveBeenCalled();
  expect(decryptBackup).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("a service path does not name the namespace, so a taken scratch name is refused after the manifest is read and before anything is decrypted", async () => {
  arrange(0);
  vi.mocked(checkTargetRestore).mockReturnValue({
    ...CHECKED,
    object: { object: "service-key", service: "flagger", database: "pg-main" },
  } as unknown as CheckedRestore);
  vi.mocked(decryptBackup).mockClear();
  vi.mocked(databaseState).mockClear();
  const { runner: fake } = runner();
  await expect(
    restoreFromTarget(REPOSITORY, fake, options({ into: "app_drill" })),
  ).rejects.toThrow(
    '--into "app_drill" names a database that already exists in pg-main',
  );
  expect(databaseState).toHaveBeenCalledTimes(1);
  expect(databaseState).toHaveBeenCalledWith(
    REPOSITORY,
    fake,
    CELL,
    "app_drill",
  );
  expect(decryptBackup).not.toHaveBeenCalled();
});
