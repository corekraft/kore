import { expect, test } from "vitest";
import {
  IDENTITY,
  OBJECT,
  STAMP,
  storedBackup,
  useRestoreHarness,
} from "./backup-restore-support.js";

const harness = useRestoreHarness();

function sqlOf(args: readonly string[]): string | undefined {
  const at = args.indexOf("--command");
  return at === -1 ? undefined : args[at + 1];
}

test("a restore into a scratch database creates it beside the live one and never touches the live database", async () => {
  harness.world.databaseExists = false;
  harness.stubTarget(storedBackup());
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
});

test("a scratch name that is not a plain database name is refused before any request", async () => {
  const fetch = harness.stubTarget(storedBackup());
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
  const fetch = harness.stubTarget(storedBackup());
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
  const fetch = harness.stubTarget(storedBackup());
  await expect(
    harness.restore({ from: OBJECT, identity: IDENTITY }, {}),
  ).rejects.toThrow("database-backups is off in vps");
  expect(fetch).not.toHaveBeenCalled();
  expect(harness.calls).toEqual([]);
});

test("a restore from inside a pod is refused before any credential is read", async () => {
  process.env["KUBERNETES_SERVICE_HOST"] = "10.43.0.1";
  const fetch = harness.stubTarget(storedBackup());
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
