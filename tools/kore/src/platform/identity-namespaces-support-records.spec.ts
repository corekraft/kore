import { beforeAll, expect, test } from "vitest";
import { loadRepository, type Repository } from "../config/index.js";
import {
  declaredApplicationNamespaces,
  notCheckedYet,
  readApplications,
  readServiceRecords,
} from "./identity-namespaces-support.js";

const reference = {
  reference: {
    namespace: "reference",
    source: "the reference app's namespace in identity-live.ts",
  },
};

let real: Repository;

beforeAll(async () => {
  real = await loadRepository("local");
});

test("the real records of infra/services are read by their metadata names", async () => {
  const records = await readServiceRecords(real.root);

  expect(records.map(({ name }) => name)).toEqual([
    "delivery-probe",
    "golden-path-example",
    "undercurrent",
  ]);
});

test("the real local environment declares the reference and undercurrent namespaces, and names the apps with none", async () => {
  const result = declaredApplicationNamespaces(
    real,
    await readApplications(real.root),
    reference,
    await readServiceRecords(real.root),
  );

  expect(result.declared.map(({ namespace }) => namespace)).toEqual([
    "reference",
    "undercurrent--local",
  ]);
  expect(result.undeclared).toEqual([
    "agent-runtime",
    "credential-provider",
    "flagger",
    "grants",
    "lanes",
  ]);
  expect(result.failures).toEqual([]);
});

test("every real record is checked or in the list of records not checked yet, in each environment it names", async () => {
  const records = await readServiceRecords(real.root);
  const applications = await readApplications(real.root);
  const names = [
    ...new Set(
      records.flatMap(({ environments }) =>
        Array.isArray(environments)
          ? environments.filter(
              (environment): environment is string =>
                typeof environment === "string",
            )
          : [],
      ),
    ),
  ];

  for (const name of names) {
    const loaded = await loadRepository(name);
    expect(
      declaredApplicationNamespaces(loaded, applications, reference, records)
        .failures,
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

test("the copy of the real local environment with undercurrent-delivery off declares only the reference namespace and leaves undercurrent out", async () => {
  const nightly = {
    ...real,
    environment: {
      ...real.environment,
      features: {
        ...real.environment.features,
        "undercurrent-delivery": false,
      },
    },
  };

  const result = declaredApplicationNamespaces(
    nightly,
    await readApplications(real.root),
    reference,
    await readServiceRecords(real.root),
  );

  expect(result.declared.map(({ namespace }) => namespace)).toEqual([
    "reference",
  ]);
  expect(result.leftOut).toEqual([
    { name: "undercurrent", reason: "undercurrent-delivery is off" },
  ]);
});
