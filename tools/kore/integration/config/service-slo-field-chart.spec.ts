import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

async function serviceXrd(sloFieldOn: boolean): Promise<string> {
  const { stdout } = await run("helm", [
    "template",
    "platform-apis",
    join(await findRoot(), "infra/charts/platform-apis"),
    "--show-only",
    "templates/service-xrd.yaml",
    "--skip-schema-validation",
    "--set",
    `features.service-slo-field=${sloFieldOn}`,
  ]);
  return stdout;
}

const sloBlock = (xrd: string): string =>
  xrd.match(/^ {16}slo:\n[\s\S]*?(?=^ {12}status:\n)/m)?.[0] ?? "";

test("with service-slo-field off, the Service XRD declares no slo property", async () => {
  expect(await serviceXrd(false)).not.toMatch(/^ {16}slo:$/m);
});

test("with service-slo-field on, the Service XRD declares an slo with its objective and both queries", async () => {
  const block = sloBlock(await serviceXrd(true));
  expect(block).toContain("objective:");
  expect(block).toContain("errorQuery:");
  expect(block).toContain("totalQuery:");
});

test("with service-slo-field off, the Service XRD renders exactly as it does without the slo block", async () => {
  const on = await serviceXrd(true);
  expect(await serviceXrd(false)).toBe(on.replace(sloBlock(on), ""));
});
