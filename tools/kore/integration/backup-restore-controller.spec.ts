import { expect, test, vi } from "vitest";
import { SIGNATURE_SUFFIX } from "./backup-restore-fixtures.js";
import {
  CIPHER,
  IDENTITY,
  MANIFEST,
  MANIFEST_KEY,
  OBJECT,
  PLAIN,
  signedBackup,
  useRestoreHarness,
} from "./backup-restore-support.js";

vi.mock("../src/cluster/backup-signing-keys.js", async () => ({
  backupSigningKeys: (await import("./backup-restore-fixtures.js")).keys,
}));

const harness = useRestoreHarness();

test("a restore pulls the object and its manifest with the read credential, decrypts on the controller, and streams the plaintext into the primary", async () => {
  const fetch = harness.stubTarget(signedBackup());
  expect(await harness.restore({ from: OBJECT, identity: IDENTITY })).toBe(0);

  expect(harness.callsTo("GET").map((call) => call.args[0])).toEqual([
    MANIFEST_KEY,
    `${MANIFEST_KEY}${SIGNATURE_SUFFIX}`,
    OBJECT,
  ]);
  expect(JSON.stringify(fetch.mock.calls)).toContain("AKIA-READ-EXAMPLE");

  const decrypt = harness.callsTo("age");
  expect(decrypt).toHaveLength(1);
  expect(decrypt[0]!.args).toEqual(["--decrypt", "--identity", IDENTITY]);
  expect(decrypt[0]!.input).toBe(CIPHER);

  expect(harness.load()!.args).toEqual([
    "--context",
    "kore-vps",
    "--namespace",
    "golden-path",
    "exec",
    "-i",
    "pg-main-1",
    "--container=postgres",
    "--",
    "psql",
    "--dbname",
    "app",
    "-v",
    "ON_ERROR_STOP=1",
    "--single-transaction",
    "--file",
    "-",
  ]);
  expect(harness.load()!.input).toBe(PLAIN);

  const order = harness.calls.map((call) => call.command);
  expect(order.indexOf("GET")).toBeLessThan(order.indexOf("age"));
  expect(order.indexOf("age")).toBeLessThan(
    harness.calls.indexOf(harness.load()!),
  );

  expect(JSON.parse(harness.output.join(""))).toEqual({
    restored: true,
    source: "target",
    object: OBJECT,
    cluster: "pg-main",
    database: "app",
  });
});

test("no decryption runs in a cluster: kubectl never receives age or a decrypt flag", async () => {
  harness.stubTarget(signedBackup());
  await harness.restore({ from: OBJECT, identity: IDENTITY });
  expect(
    harness
      .callsTo("kubectl")
      .some(
        (call) =>
          call.args.includes("age") ||
          call.args.some((arg) => arg.includes("--decrypt")),
      ),
  ).toBe(false);
});

test("a non-empty database is refused without the two opt-ins, before anything is decrypted or loaded", async () => {
  harness.world.tables = 3;
  harness.stubTarget(signedBackup());
  await expect(
    harness.restore({ from: OBJECT, identity: IDENTITY }),
  ).rejects.toThrow(
    "database app in pg-main is not empty (3 tables); restore targets a fresh database. Repeat with --overwrite-data --yes to replace it",
  );
  expect(harness.callsTo("age")).toEqual([]);
  expect(harness.load()).toBeUndefined();
});

test("a live database that is missing is never created: without --into the restore refuses before anything is decrypted, and no CREATE DATABASE runs", async () => {
  harness.world.databaseExists = false;
  harness.stubTarget(signedBackup());
  await expect(
    harness.restore({ from: OBJECT, identity: IDENTITY }),
  ).rejects.toThrow(
    "database app does not exist in pg-main; CloudNativePG creates it when the cluster bootstraps",
  );
  expect(harness.callsTo("age")).toEqual([]);
  expect(harness.load()).toBeUndefined();
  expect(
    harness.calls.some((call) =>
      call.args.some((arg) => arg.includes("CREATE DATABASE")),
    ),
  ).toBe(false);
});

test.each([
  ["missing", false],
  ["present", true],
])(
  "--into naming the live database is refused when the live database is %s: nothing is pulled or decrypted, and no CREATE DATABASE or load runs",
  async (_state, databaseExists) => {
    harness.world.databaseExists = databaseExists;
    const fetch = harness.stubTarget(signedBackup());
    await expect(
      harness.restore({ from: OBJECT, identity: IDENTITY, into: "app" }),
    ).rejects.toThrow(
      '--into "app" names the live database app, which CloudNativePG owns',
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(harness.callsTo("age")).toEqual([]);
    expect(harness.load()).toBeUndefined();
    expect(
      harness.calls.some((call) =>
        call.args.some((arg) => arg.includes("CREATE DATABASE")),
      ),
    ).toBe(false);
  },
);

test.each([
  ["a bare --into", true],
  ["an empty --into", ""],
])(
  "%s names no scratch database, so it is refused before any request, and never restores into the live database",
  async (_label, into) => {
    const fetch = harness.stubTarget(signedBackup());
    await expect(
      harness.restore({ from: OBJECT, identity: IDENTITY, into }),
    ).rejects.toThrow("--into needs a scratch database name");
    expect(fetch).not.toHaveBeenCalled();
    expect(harness.callsTo("age")).toEqual([]);
    expect(harness.load()).toBeUndefined();
  },
);

test("a server version that cannot be read is refused with the fix, and nothing is decrypted", async () => {
  harness.world.versionNum = Number.NaN;
  harness.stubTarget(signedBackup());
  await expect(
    harness.restore({ from: OBJECT, identity: IDENTITY }),
  ).rejects.toThrow(
    'could not read the PostgreSQL major of pg-main: "NaN"; nothing was decrypted. Check that the primary is ready (kore platform status shows it), then rerun kore data restore',
  );
  expect(harness.callsTo("age")).toEqual([]);
});

test("--overwrite-data without --yes is refused before any request is sent", async () => {
  const fetch = harness.stubTarget(signedBackup());
  await expect(
    harness.restore({
      from: OBJECT,
      identity: IDENTITY,
      "overwrite-data": true,
    }),
  ).rejects.toThrow(
    "--overwrite-data replaces the existing database and requires --yes",
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(harness.calls).toEqual([]);
});

test("with both opt-ins, a non-empty database is replaced: its schema is recreated before the dump loads", async () => {
  harness.world.tables = 3;
  harness.stubTarget(signedBackup());
  expect(
    await harness.restore({
      from: OBJECT,
      identity: IDENTITY,
      "overwrite-data": true,
      yes: true,
    }),
  ).toBe(0);
  expect(
    harness.load()!.input!.startsWith("DROP SCHEMA IF EXISTS public CASCADE;"),
  ).toBe(true);
  expect(harness.load()!.input!.endsWith(PLAIN)).toBe(true);
});

test("a PostgreSQL major mismatch is refused before any decryption, and nothing is loaded", async () => {
  harness.world.versionNum = 160004;
  harness.stubTarget(signedBackup());
  await expect(
    harness.restore({ from: OBJECT, identity: IDENTITY }),
  ).rejects.toThrow(
    "the backup was taken from PostgreSQL 17 and this server is 16; restore needs the same major, so nothing was decrypted",
  );
  expect(harness.callsTo("age")).toEqual([]);
  expect(harness.load()).toBeUndefined();
});

test("a manifest that describes another object is refused before anything is decrypted", async () => {
  harness.stubTarget(
    signedBackup({
      ...MANIFEST,
      artifact: { ...MANIFEST.artifact, file: "2026-11-01T02-00-00Z.sql.age" },
    }),
  );
  await expect(
    harness.restore({ from: OBJECT, identity: IDENTITY }),
  ).rejects.toThrow(
    `the manifest at ${MANIFEST_KEY} does not describe ${OBJECT}; nothing was decrypted. Pass the object key of a backup whose manifest matches it: the backup job writes each manifest beside its object under the same name`,
  );
  expect(harness.callsTo("age")).toEqual([]);
});
