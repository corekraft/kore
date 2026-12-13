import { posix } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import {
  committedEnvironment,
  featureEnabled,
  isLocalProvider,
  servicesDirectory,
} from "../config/index.js";
import {
  appliesTo,
  listing,
  recordSpec,
  serviceName,
} from "./golden-path-delivery-app-migrations.js";
import { excludedServiceValues } from "./golden-path-delivery-excluded-services.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("./golden-path-delivery-app-migrations.js");

const revision = "a".repeat(40);
const environmentDirectory = "infra/environments/nonprod/services";
const registrations = "infra/services";
const { runner } = fakeRunner();

function tree(files: Record<string, Record<string, unknown>>) {
  vi.mocked(listing).mockImplementation(
    async (_repository, _runner, _revision, directory) =>
      Object.keys(files).filter((file) => posix.dirname(file) === directory),
  );
  vi.mocked(recordSpec).mockImplementation(
    async (_repository, _runner, _revision, file) => files[file] ?? {},
  );
}

function excludedFor(name: string) {
  return excludedServiceValues(fakeRepository({ name }), runner, revision);
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(isLocalProvider).mockReturnValue(false);
  vi.mocked(committedEnvironment).mockImplementation(({ name }) => name);
  vi.mocked(servicesDirectory).mockImplementation(
    (name) => `infra/environments/${name}/services`,
  );
  vi.mocked(serviceName).mockImplementation((file) =>
    posix.basename(file, posix.extname(file)),
  );
  vi.mocked(appliesTo).mockImplementation(
    (spec, environment) =>
      !Array.isArray(spec["environments"]) ||
      spec["environments"].includes(environment),
  );
});

test("names a record that lists only local, so nonprod makes no Application for it", async () => {
  tree({
    [`${registrations}/delivery-probe.yaml`]: { environments: ["local"] },
    [`${registrations}/golden-path-example.yaml`]: { environments: ["local"] },
  });

  await expect(excludedFor("nonprod")).resolves.toEqual({
    excludedServices: ["delivery-probe", "golden-path-example"],
  });
});

test("with suborg-tenancy off, names a record of infra/services though the environment directory holds no record, since the generator reads infra/services/*.yaml", async () => {
  tree({
    [`${registrations}/delivery-probe.yaml`]: { environments: ["local"] },
  });

  const repository = fakeRepository({
    name: "nonprod",
    features: { "suborg-tenancy": false },
  });

  await expect(
    excludedServiceValues(repository, runner, revision),
  ).resolves.toEqual({ excludedServices: ["delivery-probe"] });
  expect(listing).toHaveBeenCalledWith(
    repository,
    runner,
    revision,
    "infra/services",
  );
});

test("names no record that has no environments or that names the environment", async () => {
  tree({
    [`${registrations}/open.yaml`]: {},
    [`${registrations}/named.yaml`]: { environments: ["local", "nonprod"] },
  });

  await expect(excludedFor("nonprod")).resolves.toEqual({});
});

test("reads the records of the environment directory as well as the registrations", async () => {
  tree({
    [`${environmentDirectory}/shop.json`]: { environments: ["prod"] },
    [`${registrations}/other.yaml`]: { environments: ["prod"] },
  });

  await expect(excludedFor("nonprod")).resolves.toEqual({
    excludedServices: ["other", "shop"],
  });
});

test("skips a release file, which is not a record", async () => {
  tree({
    [`${environmentDirectory}/shop.release.json`]: { environments: ["prod"] },
  });

  await expect(excludedFor("nonprod")).resolves.toEqual({});
});

test("names a record once when both of its files leave the environment out", async () => {
  tree({
    [`${environmentDirectory}/shop.json`]: { environments: ["local"] },
    [`${registrations}/shop.yaml`]: { environments: ["local"] },
  });

  await expect(excludedFor("nonprod")).resolves.toEqual({
    excludedServices: ["shop"],
  });
});

test("reads the records at the revision, so a work tree edit changes nothing", async () => {
  tree({ [`${registrations}/shop.yaml`]: { environments: ["local"] } });

  await excludedFor("nonprod");

  expect(listing).toHaveBeenCalledWith(
    expect.anything(),
    runner,
    revision,
    registrations,
  );
  expect(recordSpec).toHaveBeenCalledWith(
    expect.anything(),
    runner,
    revision,
    `${registrations}/shop.yaml`,
  );
});

test("passes nothing for a local provider, which runs every record", async () => {
  vi.mocked(isLocalProvider).mockReturnValue(true);
  tree({ [`${registrations}/shop.yaml`]: { environments: ["prod"] } });

  await expect(excludedFor("local")).resolves.toEqual({});
  expect(listing).not.toHaveBeenCalled();
});

test("with app-env-record-filter off, passes nothing and reads no record, so the render is as before", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  tree({ [`${registrations}/shop.yaml`]: { environments: ["local"] } });

  const repository = fakeRepository({ name: "nonprod" });

  await expect(
    excludedServiceValues(repository, runner, revision),
  ).resolves.toEqual({});
  expect(featureEnabled).toHaveBeenCalledWith(
    repository.environment,
    "app-env-record-filter",
  );
  expect(listing).not.toHaveBeenCalled();
});

test("with app-env-record-filter on, names the records that leave the environment out", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  tree({ [`${registrations}/shop.yaml`]: { environments: ["local"] } });

  await expect(excludedFor("nonprod")).resolves.toEqual({
    excludedServices: ["shop"],
  });
});
