import { expect, test, vi } from "vitest";
import {
  IDENTITY,
  OBJECT,
  STAMP,
  signedBackup,
  useRestoreHarness,
} from "./backup-restore-support.js";

vi.mock("../src/cluster/backup-signing-keys.js", async () => ({
  backupSigningKeys: (await import("./backup-restore-fixtures.js")).keys,
}));

const harness = useRestoreHarness();

function sqlOf(args: readonly string[]): string | undefined {
  const at = args.indexOf("--command");
  return at === -1 ? undefined : args[at + 1];
}

test("a restore into a scratch database creates it beside the live one and never touches the live database", async () => {
  harness.world.databaseExists = false;
  harness.stubTarget(signedBackup());
  expect(
    await harness.restore({
      from: OBJECT,
      identity: IDENTITY,
      into: "app_drill",
    }),
  ).toBe(0);

  const create = harness
    .callsTo("kubectl")
    .find((call) => sqlOf(call.args) === 'CREATE DATABASE "app_drill"');
  expect(create).toBeDefined();
  expect(create!.args).toContain("postgres");
  expect(harness.load()!.args).toContain("app_drill");
  expect(
    harness
      .callsTo("kubectl")
      .some((call) => call.args[call.args.indexOf("--dbname") + 1] === "app"),
  ).toBe(false);
  expect(JSON.parse(harness.output.join("")).database).toBe("app_drill");
  const probe = harness.calls.findIndex(
    (call) => sqlOf(call.args)?.includes("FROM pg_database") === true,
  );
  const fetched = harness.calls.findIndex((call) => call.command === "GET");
  expect(probe).toBeGreaterThanOrEqual(0);
  expect(probe).toBeLessThan(fetched);
});

const EXISTING_OPT_INS: [string, Record<string, boolean>][] = [
  ["no opt-in", {}],
  ["--overwrite-data --yes", { "overwrite-data": true, yes: true }],
];

test.each(
  ["postgres", "analytics"].flatMap((into) =>
    EXISTING_OPT_INS.map(([label, opts]) => [into, label, opts] as const),
  ),
)(
  "--into %s, a database that already exists, is refused under %s: nothing is pulled, decrypted, dropped, created or loaded",
  async (into, _label, opts) => {
    harness.world.databaseExists = true;
    const fetch = harness.stubTarget(signedBackup());
    await expect(
      harness.restore({ from: OBJECT, identity: IDENTITY, into, ...opts }),
    ).rejects.toThrow(
      `--into "${into}" names a database that already exists in pg-main`,
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(harness.callsTo("age")).toEqual([]);
    expect(harness.load()).toBeUndefined();
    expect(
      harness.calls.some(
        (call) =>
          sqlOf(call.args)?.startsWith("CREATE DATABASE") === true ||
          call.input?.includes("DROP SCHEMA") === true,
      ),
    ).toBe(false);
  },
);

test("--into an existing database with --overwrite-data alone is refused for the missing --yes, before any request is sent", async () => {
  harness.world.databaseExists = true;
  const fetch = harness.stubTarget(signedBackup());
  await expect(
    harness.restore({
      from: OBJECT,
      identity: IDENTITY,
      into: "analytics",
      "overwrite-data": true,
    }),
  ).rejects.toThrow(
    "--overwrite-data replaces the existing database and requires --yes",
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(harness.calls).toEqual([]);
});

test("a scratch name that is not a plain database name is refused before any request", async () => {
  const fetch = harness.stubTarget(signedBackup());
  await expect(
    harness.restore({
      from: OBJECT,
      identity: IDENTITY,
      into: 'app"; DROP DATABASE app; --',
    }),
  ).rejects.toThrow(
    '--into "app"; DROP DATABASE app; --" is not a database name',
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(harness.calls).toEqual([]);
});

test("a key outside this environment is refused before any request is sent", async () => {
  const fetch = harness.stubTarget(signedBackup());
  await expect(
    harness.restore({
      from: `prod/golden-path/pg-main/app/${STAMP}`,
      identity: IDENTITY,
    }),
  ).rejects.toThrow("is not an object the vps backup target holds");
  expect(fetch).not.toHaveBeenCalled();
  expect(harness.calls).toEqual([]);
});

test("with database-backups off, nothing is read, decrypted or written", async () => {
  const fetch = harness.stubTarget(signedBackup());
  await expect(
    harness.restore({ from: OBJECT, identity: IDENTITY }, {}),
  ).rejects.toThrow("database-backups is off in vps");
  expect(fetch).not.toHaveBeenCalled();
  expect(harness.calls).toEqual([]);
});

test("a restore from inside a pod is refused before any credential is read", async () => {
  process.env["KUBERNETES_SERVICE_HOST"] = "10.43.0.1";
  const fetch = harness.stubTarget(signedBackup());
  await expect(
    harness.restore({ from: OBJECT, identity: IDENTITY }),
  ).rejects.toThrow(
    "restore from the backup target never runs from a job or a pod",
  );
  expect(fetch).not.toHaveBeenCalled();
  expect(harness.calls).toEqual([]);
});

test("--into applies only to a restore from the backup target, so a local export refuses it", async () => {
  await expect(
    harness.restore({ from: "pg-main.sql.age", into: "app_drill" }),
  ).rejects.toThrow(
    "--into applies only to a restore from the backup target (an object key with a slash); a local export loads into the database it holds",
  );
  expect(harness.calls).toEqual([]);
});
