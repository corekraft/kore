import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const repository = fileURLToPath(new URL("../../../../../", import.meta.url));
const chart = "infra/charts/platform-apis";
const mcp = /^\s+mcp:\s*$/gm;

function renderServiceXrd(mcpEndpoints: boolean): string {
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
      `features.mcp-endpoints=${mcpEndpoints}`,
    ],
    { encoding: "utf8", cwd: repository },
  );
}

function count(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

test.skip("[Capability request: the Service record takes mcp on bff behind mcp-endpoints](https://github.com/corekraft/kore/issues/7917). The mcp property renders once under bff only while mcp-endpoints is on, once its request lands", () => {
  expect(count(renderServiceXrd(true), mcp)).toBe(1);
  expect(count(renderServiceXrd(false), mcp)).toBe(0);
});
