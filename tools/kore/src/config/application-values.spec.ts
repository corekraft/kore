import { expect, test } from "vitest";
import { applicationValues } from "./application-values.js";
import { fakeEnvironment, fakeRepository } from "./config-support.js";

test("an application's values files are the ones the environment lists for that application, and none for another", () => {
  const values = [
    "infra/environments/local/values/grants.yaml",
    "infra/environments/local/values/grants-nodes.yaml",
  ];
  const repository = fakeRepository({
    environment: fakeEnvironment({
      applicationValues: { grants: values },
    }),
  });
  expect(applicationValues(repository, "grants")).toEqual(values);
  expect(applicationValues(repository, "reference")).toEqual([]);
});
