import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";

const root = new URL("../../../../", import.meta.url);
const realValueAudience = "openbao-real-values";
const anySuborgAudience = "openbao-any-suborg";

const read = (path: string) => readFile(new URL(path, root), "utf8");

async function chartText(): Promise<string> {
  const files = [
    "apps/secrets-api/charts/workload/values.yaml",
    "apps/secrets-api/charts/workload/templates/secrets-api.yaml",
  ];
  return (await Promise.all(files.map(read))).join("\n");
}

test("the chart runs the API as the ServiceAccount secrets-api, which every role binds", async () => {
  const chart = await read(
    "apps/secrets-api/charts/workload/templates/secrets-api.yaml",
  );
  expect(chart).toContain("serviceAccountName: secrets-api");
  const tfvars = await read(
    "infra/tofu/stacks/secrets-api/kore-nonprod.tfvars",
  );
  expect(tfvars).toMatch(/^service_account_name\s*=\s*"secrets-api"$/m);
});

test("the chart projects the audience openbao, and the stack's roles use only openbao and openbao-real-values", async () => {
  const values = await read("apps/secrets-api/charts/workload/values.yaml");
  expect(values).toMatch(/serviceAccountToken:\n {2}audience: openbao\n/);
  const stack = await read("infra/tofu/stacks/secrets-api/main.tf");
  const audiences = [...stack.matchAll(/audience\s*=\s*"([^"]+)"/g)].map(
    (match) => match[1],
  );
  expect(new Set(audiences)).toEqual(new Set(["openbao", realValueAudience]));
});

test("the chart mounts no token with a real-value or any-suborg audience, so the API cannot log in with those roles", async () => {
  const text = await chartText();
  expect(text).not.toContain(realValueAudience);
  expect(text).not.toContain(anySuborgAudience);
});

test("no chart grants the API's account serviceaccounts/token", async () => {
  expect(await chartText()).not.toContain("serviceaccounts/token");
});
