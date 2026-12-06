import { expect, test } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { databaseBackupsArgs } from "./database-backups-args.js";

const environment = (features: Record<string, boolean>) =>
  fakeEnvironment({
    platform: { domain: "kore.internal", organizationId: "platform" },
    gateway: { namespace: "kore-system", name: "kore-gateway", port: 8443 },
    features,
  });

test("the PostgreSQL API and its RBAC are handed the backups value only while database-backups is on", () => {
  const on = environment({ "database-backups": true });
  expect(databaseBackupsArgs(on, "kore-postgresql-api")).toEqual([
    "--set",
    "databaseBackups=true",
  ]);
  expect(databaseBackupsArgs(on, "kore-postgresql-rbac")).toEqual([
    "--set",
    "databaseBackups=true",
  ]);
});

test("no value is passed while the flag is off or absent", () => {
  expect(
    databaseBackupsArgs(
      environment({ "database-backups": false }),
      "kore-postgresql-api",
    ),
  ).toEqual([]);
  expect(databaseBackupsArgs(environment({}), "kore-postgresql-api")).toEqual(
    [],
  );
});

test("no other component takes the value", () => {
  expect(
    databaseBackupsArgs(
      environment({ "database-backups": true }),
      "kore-platform-config",
    ),
  ).toEqual([]);
});
