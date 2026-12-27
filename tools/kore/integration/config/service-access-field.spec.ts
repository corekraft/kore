import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterEach, expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { dir, fixture, record, type Fixture } from "./app-records-support.js";

const run = promisify(execFile);

const serviceRequest =
  "request 6907: [Capability request: the Service record takes access on frontend and bff behind service-access-field](https://github.com/corekraft/kore/issues/6907)";

const recordRulesRequest =
  "request 6908: [Capability request: the record rules check access behind service-access-field](https://github.com/corekraft/kore/issues/6908)";

const accessKey = /^\s+access:\s*$/gm;

async function renderedAccessKeys(flag: boolean): Promise<number> {
  const root = await findRoot();
  const { stdout } = await run(
    "helm",
    [
      "template",
      "platform-apis",
      "infra/charts/platform-apis",
      "--show-only",
      "templates/service-xrd.yaml",
      "--skip-schema-validation",
      "--set",
      `features.service-access-field=${flag}`,
    ],
    { cwd: root },
  );
  return stdout.match(accessKey)?.length ?? 0;
}

let made: Fixture | undefined;

afterEach(async () => {
  await made?.remove();
  made = undefined;
});

test.skip(`${serviceRequest}: the Service XRD takes access on frontend and bff only while service-access-field is on, once its request lands`, async () => {
  expect(
    await renderedAccessKeys(true),
    "the Service XRD must render an access key under frontend and under bff while service-access-field is on",
  ).toBe(2);
  expect(
    await renderedAccessKeys(false),
    "the Service XRD must render no access key while service-access-field is off",
  ).toBe(0);
});

test.skip(`${recordRulesRequest}: validate refuses an unknown reach in access only while service-access-field is on, once its request lands`, async () => {
  made = await fixture({
    [`${dir}/leads.json`]: record("leads", {
      components: { bff: { access: "private-user" } },
    }),
  });
  const withFlag = await made.check({
    features: { "service-access-field": true },
  });
  expect(
    withFlag.errors.filter((error) => error.includes("unknown reach")),
    "validate must refuse an access reach it does not know, with the words unknown reach, while service-access-field is on",
  ).toHaveLength(1);
  const withoutFlag = await made.check();
  expect(
    withoutFlag.errors.filter((error) => error.includes("unknown reach")),
    "validate must not check access while service-access-field is off",
  ).toHaveLength(0);
});
