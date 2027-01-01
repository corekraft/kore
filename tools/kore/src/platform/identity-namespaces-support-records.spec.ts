import { beforeAll, expect, test } from "vitest";
import { loadRepository, type Repository } from "../config/index.js";
import { excludedServiceValues } from "./golden-path-delivery-excluded-services.js";
import {
  declaredApplicationNamespaces,
  notCheckedYet,
  readApplications,
  readServiceRecords,
  type GoldenPathRecord,
} from "./identity-namespaces-support.js";
import {
  readEnvironmentFolders,
  workingTreeGit,
} from "./identity-namespaces-files-support.js";

const reference = {
  reference: {
    namespace: "reference",
    source: "the reference app's namespace in identity-live.ts",
  },
};

let real: Repository;
let records: GoldenPathRecord[];
let applications: string[];
const sharedRepositories = new Map<string, Promise<Repository>>();

function loadEnvironmentOnce(name: string): Promise<Repository> {
  let repository = sharedRepositories.get(name);
  if (repository === undefined) {
    repository = loadRepository(name);
    sharedRepositories.set(name, repository);
  }
  return repository;
}

beforeAll(async () => {
  real = await loadEnvironmentOnce("local");
  records = await readServiceRecords(real.root, real.environment.name);
  applications = await readApplications(real.root);
});

test("the real records of infra/services and the local records folder are read by their metadata names", async () => {
  expect(records.map(({ name }) => name)).toEqual([
    "delivery-probe",
    "golden-path-example",
    "undercurrent",
    "lanes",
  ]);
});

test("the real local environment declares the reference, undercurrent and lanes namespaces, and names the apps with none", async () => {
  const result = declaredApplicationNamespaces(
    real,
    applications,
    reference,
    records,
  );

  expect(result.declared.map(({ namespace }) => namespace)).toEqual([
    "lanes--local",
    "reference",
    "undercurrent--local",
  ]);
  expect(result.undeclared).toEqual([
    "agent-runtime",
    "credential-provider",
    "flagger",
    "grants",
    "secrets-api",
  ]);
  expect(result.failures).toEqual([]);
});

test("every real record is checked or in the list of records not checked yet, in each environment folder that has an environment.yaml", async () => {
  for (const name of await readEnvironmentFolders(real.root)) {
    const loaded = await loadEnvironmentOnce(name);
    const { excludedServices = [] } = await excludedServiceValues(
      loaded,
      workingTreeGit(real.root),
      "HEAD",
    );
    expect(
      declaredApplicationNamespaces(
        loaded,
        applications,
        reference,
        records,
        excludedServices,
      ).failures,
      `environment ${name}`,
    ).toEqual([]);
  }
});

test("the list of records not checked yet holds the two records and both tickets", () => {
  expect(notCheckedYet).toEqual({
    title: "not checked yet",
    records: ["golden-path-example", "delivery-probe"],
    links: [
      "https://github.com/corekraft/kore/issues/9416",
      "https://github.com/corekraft/kore/issues/9417",
    ],
  });
});
