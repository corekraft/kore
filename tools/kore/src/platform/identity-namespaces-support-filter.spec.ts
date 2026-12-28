import { expect, test } from "vitest";
import { loadRepository } from "../config/index.js";
import { excludedServiceValues } from "./golden-path-delivery-excluded-services.js";
import {
  declaredApplicationNamespaces,
  readServiceRecords,
} from "./identity-namespaces-support.js";
import { workingTreeGit } from "./identity-namespaces-files-support.js";

const reference = {
  reference: {
    namespace: "reference",
    source: "the reference app's namespace in identity-live.ts",
  },
};

const delivered = ["delivery-probe", "golden-path-example"];

async function leftOutOf(environment: string) {
  const loaded = await loadRepository(environment);
  const values = await excludedServiceValues(
    loaded,
    workingTreeGit(loaded.root),
    "HEAD",
  );
  const result = declaredApplicationNamespaces(
    loaded,
    [],
    reference,
    await readServiceRecords(loaded.root, loaded.environment.name),
    values.excludedServices ?? [],
  );
  return { values, leftOut: result.leftOut };
}

test("the vps environment with the record filter off delivers both golden path records", async () => {
  const { values, leftOut } = await leftOutOf("vps");

  expect(values).toEqual({});
  expect(leftOut.filter(({ name }) => delivered.includes(name))).toEqual([]);
});

test("the nonprod environment with the record filter on leaves out both golden path records", async () => {
  const { values, leftOut } = await leftOutOf("nonprod");

  expect(values.excludedServices).toEqual(expect.arrayContaining(delivered));
  expect(leftOut.filter(({ name }) => delivered.includes(name))).toEqual([
    {
      name: "delivery-probe",
      reason: "app-env-record-filter leaves it out of nonprod",
    },
    {
      name: "golden-path-example",
      reason: "app-env-record-filter leaves it out of nonprod",
    },
  ]);
});

test("the local provider delivers both golden path records, whatever the record filter says", async () => {
  const local = await loadRepository("local");
  const loaded = {
    ...local,
    environment: {
      ...local.environment,
      name: "scratch-local",
      features: {
        ...local.environment.features,
        "app-env-record-filter": true,
      },
    },
  };
  const values = await excludedServiceValues(
    loaded,
    workingTreeGit(loaded.root),
    "HEAD",
  );
  const result = declaredApplicationNamespaces(
    loaded,
    [],
    reference,
    await readServiceRecords(loaded.root, loaded.environment.name),
    values.excludedServices ?? [],
  );

  expect(values).toEqual({});
  expect(result.leftOut.map(({ name }) => name)).toEqual(["flag-service"]);
});
