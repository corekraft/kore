import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";
import { expect, test } from "vitest";

const repositoryFile = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

const madeUpFlag = "secrets-api-made-up-values";

const madeUpFlagIn = (environment: string): unknown =>
  (
    parseDocument(
      repositoryFile(`infra/environments/${environment}/environment.yaml`),
    ).toJS() as { features: Record<string, unknown> }
  ).features[madeUpFlag];

test.each(["prod", "vps", "managed-example"])(
  "the made-up flag has no key in %s. Activation turns it on in kore-local first, then in kore-nonprod after a recorded kore-local run.",
  (environment) => {
    expect(madeUpFlagIn(environment)).toBeUndefined();
  },
);

test("the chart default holds the made-up setting off", () => {
  const values = parseDocument(
    repositoryFile("apps/secrets-api/charts/workload/values.yaml"),
  ).toJS() as { madeUpValues: string };
  expect(values.madeUpValues).toBe("off");
});
