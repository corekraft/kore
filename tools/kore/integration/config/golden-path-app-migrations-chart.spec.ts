import { expect, test } from "vitest";
import {
  bffDigest,
  command,
  delivery,
  entry,
  evaluateOne,
  job,
  migrating,
  migrationSpec,
  migrationValues,
  useScratchChart,
  workload,
} from "./golden-path-app-migrations-chart-support.js";

useScratchChart();

test("with appMigrations absent every render of the ApplicationSet stays identical, whichever flags are on", async () => {
  const flagSets = [
    [],
    ["--set", "appDelivery=true"],
    ["--set", "appDelivery=true", "--set", "appImageGhcrPull=true"],
    ["--set", "serviceDatabases=true"],
    ["--set", "serviceDatabases=true", "--set", "migrationHook=true"],
  ];
  for (const flags of flagSets) {
    expect(await delivery(...flags, "--set-json", "appMigrations=[]")).toBe(
      await delivery(...flags),
    );
  }
});

test("with appMigrations naming a service the ApplicationSet carries one values key, so the sync never reads two", async () => {
  const rendered = await delivery(...migrating);
  expect(rendered.match(/^ {10}values:/gm)).toHaveLength(1);
});

test("a record of a listed service that has spec.migration.command gets the migration value, its databases and the app-delivery feature", async () => {
  const values = await migrationValues();
  const auth = await evaluateOne("auth", migrationSpec, values);
  expect(auth).toEqual({
    databases: [entry],
    migration: {
      enabled: true,
      command,
      connectionSecret: { name: "auth-db-connection" },
      credentialSecret: { name: "auth-db-app" },
    },
    features: { "app-delivery": true },
  });
});

test("a listed service whose record has no spec.migration.command gets no migration and no feature", async () => {
  const values = await migrationValues();
  const auth = await evaluateOne("auth", { databases: [entry] }, values);
  expect(auth).toEqual({ databases: [entry] });
});

test("a service that is not in appMigrations gets no migration, even when its record has a command", async () => {
  const values = await migrationValues();
  const billing = await evaluateOne("billing", migrationSpec, values);
  expect(billing).toEqual({ databases: [entry] });
});

test("with dynamicDdlCredential on the migration value also names the dynamic-ddl-credential feature", async () => {
  const values = await migrationValues("--set", "dynamicDdlCredential=true");
  const auth = await evaluateOne("auth", migrationSpec, values);
  expect(auth.features).toEqual({
    "app-delivery": true,
    "dynamic-ddl-credential": true,
  });
});

test("with service-listener-sets on the migration value keeps the ingress names beside the migration", async () => {
  const values = await migrationValues(
    "--set",
    "suborgTenancy=true",
    "--set",
    "serviceRecords=true",
    "--set",
    "serviceListenerSets=true",
    "--set-string",
    "ingress.internalDomain=internal.kore.internal",
    "--set-string",
    "ingress.internalGateway.name=kore-gateway",
    "--set-string",
    "ingress.internalGateway.namespace=kore-system",
  );
  const auth = await evaluateOne(
    "auth",
    { ...migrationSpec, organization: "acme" },
    values,
  );
  expect(Object.keys(auth).sort()).toEqual([
    "databases",
    "features",
    "ingress",
    "migration",
  ]);
});

test("with migrationHook on the ApplicationSet keeps its own migration value, whether appMigrations is set or not", async () => {
  const hook = [
    "--set",
    "appDelivery=true",
    "--set",
    "appImageGhcrPull=true",
    "--set",
    "serviceDatabases=true",
    "--set",
    "migrationHook=true",
  ];
  expect(await delivery(...hook, "--set-json", 'appMigrations=["auth"]')).toBe(
    await delivery(...hook),
  );
});

test("appMigrations without appDelivery fails the render and names appDelivery", async () => {
  await expect(
    delivery(
      "--set",
      "serviceDatabases=true",
      "--set-json",
      'appMigrations=["auth"]',
    ),
  ).rejects.toThrow(/appMigrations needs appDelivery/);
});

test("appMigrations without serviceDatabases fails the render and names serviceDatabases", async () => {
  await expect(
    delivery(
      "--set",
      "appDelivery=true",
      "--set",
      "appImageGhcrPull=true",
      "--set-json",
      'appMigrations=["auth"]',
    ),
  ).rejects.toThrow(/appMigrations needs serviceDatabases/);
});

test("appMigrations without appImageGhcrPull fails the render and names appImageGhcrPull, so the Job never runs the template image", async () => {
  await expect(
    delivery(
      "--set",
      "appDelivery=true",
      "--set",
      "serviceDatabases=true",
      "--set-json",
      'appMigrations=["auth"]',
    ),
  ).rejects.toThrow(/appMigrations needs appImageGhcrPull/);
});

test("appMigrations with a name that is not a service name fails the schema", async () => {
  await expect(
    delivery(
      "--set",
      "appDelivery=true",
      "--set",
      "appImageGhcrPull=true",
      "--set",
      "serviceDatabases=true",
      "--set-json",
      'appMigrations=["Not_A_Name"]',
    ),
  ).rejects.toThrow(/appMigrations/);
});

test("the migrate Job runs the ghcr.io digest image of the bff and the command of the record, as a Sync hook", async () => {
  const values = await migrationValues();
  const auth = await evaluateOne("auth", migrationSpec, values);
  const docs = await workload("service-release-frontend-and-bff.json", auth);
  const migrate = job(docs, "auth-migrate");
  expect(migrate).toContain(`image: "ghcr.io/corekraft/auth/bff@${bffDigest}"`);
  expect(migrate).toContain(
    `command: ["node","--experimental-strip-types","src/migrate-main.ts"]`,
  );
  expect(migrate).toContain("argocd.argoproj.io/hook: Sync");
  expect(migrate).not.toContain("imagePullSecrets");
  expect(migrate).not.toContain("kotlin-bff-template");
});

test("with a service not in appMigrations the workload renders no migrate Job", async () => {
  const values = await migrationValues();
  const billing = await evaluateOne("billing", migrationSpec, values);
  const docs = await workload("service-release-frontend-and-bff.json", billing);
  expect(job(docs, "auth-migrate")).toBeUndefined();
});

test("with app-image-ghcr-pull on and no bff digest in the release the migrate Job fails the render, so it never runs the template image", async () => {
  const values = await migrationValues();
  const auth = await evaluateOne("auth", migrationSpec, values);
  await expect(
    workload("service-release-frontend-only.json", auth),
  ).rejects.toThrow(
    /appImageGhcrPull needs a release file with a digest for the bff/,
  );
});
