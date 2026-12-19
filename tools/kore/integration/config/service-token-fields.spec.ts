import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import {
  dir,
  fixture,
  record,
  type Fixture,
} from "./app-records-support.js";

const repository = fileURLToPath(new URL("../../../../", import.meta.url));
const chart = "infra/charts/platform-apis";
const scopes = /^\s+scopes:\s*$/gm;
const grants = /^\s+grants:\s*$/gm;
const serviceRecordRequest =
  "[Capability request: the Service record takes scopes and grants behind service-token-checks](https://github.com/corekraft/kore/issues/6918)";
const recordRulesRequest =
  "[Capability request: the record rules check scopes and grants behind service-token-checks](https://github.com/corekraft/kore/issues/6921)";

const made: Fixture[] = [];

async function repo(...args: Parameters<typeof fixture>): Promise<Fixture> {
  const created = await fixture(...args);
  made.push(created);
  return created;
}

afterEach(async () => {
  for (const created of made.splice(0)) {
    await created.remove();
  }
});

function renderServiceXrd(serviceTokenChecks: boolean): string {
  return execFileSync(
    "helm",
    [
      "template",
      "platform-apis",
      chart,
      "--show-only",
      "templates/service-xrd.yaml",
      "--skip-schema-validation",
      "--set",
      "features.service-access-field=true",
      "--set",
      `features.service-token-checks=${serviceTokenChecks}`,
    ],
    { encoding: "utf8", cwd: repository },
  );
}

function count(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

test.skip(`request 6918: ${serviceRecordRequest}. The Service XRD declares scopes and grants only while service-token-checks is on, once its request lands`, () => {
  const on = renderServiceXrd(true);
  expect(count(on, scopes)).toBe(2);
  expect(count(on, grants)).toBe(2);

  const off = renderServiceXrd(false);
  expect(count(off, scopes)).toBe(0);
  expect(count(off, grants)).toBe(0);
});

test.skip(`request 6921: ${recordRulesRequest}. A Service with internal-system access and no scopes fails only while service-token-checks is on, once its request lands`, async () => {
  const f = await repo({
    [`${dir}/leads.json`]: record("leads", {
      components: { bff: { access: "internal-system" } },
    }),
  });

  const on = await f.check({
    features: { "service-access-field": true, "service-token-checks": true },
  });
  expect(
    on.errors.filter((error) => error.includes("states no scopes")),
  ).toHaveLength(1);

  const off = await f.check({
    features: { "service-access-field": true },
  });
  expect(
    off.errors.filter((error) => error.includes("states no scopes")),
  ).toHaveLength(0);
});
