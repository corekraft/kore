import { beforeEach, expect, test, vi } from "vitest";
import { appMigrationValues } from "./golden-path-delivery-app-migrations.js";
import { claimedNameValues } from "./golden-path-delivery-claimed-names.js";
import { refuseUnacceptedDatabases } from "./golden-path-delivery-database-claims.js";
import { excludedServiceValues } from "./golden-path-delivery-excluded-services.js";
import {
  derivedValues,
  recordOrganizationHostValues,
} from "./golden-path-delivery-derived.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("./golden-path-delivery-database-claims.js");
vi.mock("./golden-path-delivery-claimed-names.js");
vi.mock("./golden-path-delivery-app-migrations.js");
vi.mock("./golden-path-delivery-excluded-services.js");

const revision = "a".repeat(40);
const templates = {
  "static-frontend": { image: "ghcr.io/o/fe", digest: "sha256:1" },
  "kotlin-bff": { image: "ghcr.io/o/bff", digest: "sha256:2" },
};

function repositoryWith(databases: boolean) {
  const base = fakeRepository();
  return {
    ...base,
    environment: {
      ...base.environment,
      features: databases
        ? { "golden-path-databases": true }
        : { "golden-path-databases": false },
    },
  };
}

beforeEach(() => {
  vi.mocked(refuseUnacceptedDatabases).mockResolvedValue(undefined);
  vi.mocked(claimedNameValues).mockResolvedValue({});
  vi.mocked(appMigrationValues).mockResolvedValue({});
  vi.mocked(excludedServiceValues).mockResolvedValue({});
});

test("with the databases flag off, no database check runs and no serviceDatabases value is passed", async () => {
  const { runner } = fakeRunner();

  const values = await derivedValues(
    repositoryWith(false),
    runner,
    revision,
    templates,
  );

  expect(values).not.toHaveProperty("serviceDatabases");
  expect(refuseUnacceptedDatabases).not.toHaveBeenCalled();
});

test("with the databases flag on, a checked database set passes serviceDatabases", async () => {
  const { runner } = fakeRunner();

  const values = await derivedValues(
    repositoryWith(true),
    runner,
    revision,
    templates,
  );

  expect(values).toMatchObject({ serviceDatabases: true });
  expect(refuseUnacceptedDatabases).toHaveBeenCalledWith(
    expect.anything(),
    runner,
    revision,
    templates,
    false,
  );
});

test("the claimed names are passed alongside the database values", async () => {
  vi.mocked(claimedNameValues).mockResolvedValue({
    claimedNames: { shop: ["shop.example.com"] },
  });
  const { runner } = fakeRunner();

  const values = await derivedValues(
    repositoryWith(true),
    runner,
    revision,
    templates,
  );

  expect(values).toEqual({
    serviceDatabases: true,
    claimedNames: { shop: ["shop.example.com"] },
  });
});

test("with the databases flag on, the migration list is passed alongside the other derived values, read at the revision", async () => {
  vi.mocked(appMigrationValues).mockResolvedValue({
    appMigrations: ["undercurrent"],
  });
  const { runner } = fakeRunner();
  const repository = repositoryWith(true);

  const values = await derivedValues(repository, runner, revision, templates);

  expect(values).toMatchObject({ appMigrations: ["undercurrent"] });
  expect(appMigrationValues).toHaveBeenCalledWith(repository, runner, revision);
});

test("with the databases flag off, no migration list is read and nothing is refused, even for a Service with a migration command", async () => {
  vi.mocked(appMigrationValues).mockRejectedValue(
    new Error("refused: a Service has spec.migration.command"),
  );
  const { runner } = fakeRunner();

  const values = await derivedValues(
    repositoryWith(false),
    runner,
    revision,
    templates,
  );

  expect(values).not.toHaveProperty("appMigrations");
  expect(appMigrationValues).not.toHaveBeenCalled();
});

test("the excluded services are passed with the databases flag off too, read at the revision", async () => {
  vi.mocked(excludedServiceValues).mockResolvedValue({
    excludedServices: ["delivery-probe"],
  });
  const { runner } = fakeRunner();
  const repository = repositoryWith(false);

  const values = await derivedValues(repository, runner, revision, templates);

  expect(values).toEqual({ excludedServices: ["delivery-probe"] });
  expect(excludedServiceValues).toHaveBeenCalledWith(
    repository,
    runner,
    revision,
  );
});

test("while the record-organization-host flag is on, each host takes the Service record's organization", () => {
  const base = fakeRepository();
  const environment = {
    ...base.environment,
    platform: { domain: "kore.internal", organizationId: "platform" },
    features: { "record-organization-host": true },
  };
  expect(recordOrganizationHostValues(environment)).toEqual({
    recordOrganizationHost: true,
    platformOrganization: "platform",
  });
});

test.each([
  ["off", { "record-organization-host": false }],
  ["absent", {}],
])(
  "while the record-organization-host flag is %s, every host takes the platform organization, whatever the record says",
  (_state, features) => {
    const base = fakeRepository();
    const environment = {
      ...base.environment,
      platform: { domain: "kore.internal", organizationId: "platform" },
      features,
    };
    expect(recordOrganizationHostValues(environment)).toEqual({
      recordOrganizationHost: false,
      platformOrganization: "platform",
    });
  },
);
