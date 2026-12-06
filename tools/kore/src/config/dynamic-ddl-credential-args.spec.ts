import { expect, test } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { dynamicDdlCredentialArgs } from "./dynamic-ddl-credential-args.js";

const environment = (features: Record<string, boolean>) =>
  fakeEnvironment({
    platform: { domain: "kore.internal", organizationId: "platform" },
    gateway: { namespace: "kore-system", name: "kore-gateway", port: 8443 },
    features,
  });

test("the PostgreSQL API is handed the dynamic DDL credential value while dynamic-ddl-credential and database-role-split are on", () => {
  const on = environment({
    "database-role-split": true,
    "dynamic-ddl-credential": true,
  });
  expect(dynamicDdlCredentialArgs(on, "kore-postgresql-api")).toEqual([
    "--set",
    "dynamicDdlCredential=true",
  ]);
});

test("no value is passed while dynamic-ddl-credential is off or absent", () => {
  expect(
    dynamicDdlCredentialArgs(
      environment({
        "database-role-split": true,
        "dynamic-ddl-credential": false,
      }),
      "kore-postgresql-api",
    ),
  ).toEqual([]);
  expect(
    dynamicDdlCredentialArgs(
      environment({ "database-role-split": true }),
      "kore-postgresql-api",
    ),
  ).toEqual([]);
});

test("no other component takes the value, not even the PostgreSQL RBAC", () => {
  const on = environment({
    "database-role-split": true,
    "dynamic-ddl-credential": true,
  });
  expect(dynamicDdlCredentialArgs(on, "kore-postgresql-rbac")).toEqual([]);
  expect(dynamicDdlCredentialArgs(on, "kore-platform-config")).toEqual([]);
});
