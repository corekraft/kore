import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
    signer: "s",
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
    signer: "s",
  },
});
const parameter = `            - name: features.golden-path-ingress-limit\n              value: "true"\n`;

async function delivery(...extra: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set",
    `revision=${"c".repeat(40)}`,
    "--set",
    "environment=local",
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set",
    "ingress.platformDomain=kore.internal",
    "--set",
    "ingress.gatewayClassName=agentgateway",
    ...extra,
  ]);
  return stdout;
}

test("with golden-path-ingress-limit off the ApplicationSet passes no ingress-limit feature, so the flag-off render is unchanged", async () => {
  expect(await delivery()).not.toContain("golden-path-ingress-limit");
});

test("with golden-path-ingress-limit on the ApplicationSet passes the feature to each workload as a parameter", async () => {
  expect(await delivery("--set", "goldenPathIngressLimit=true")).toContain(
    parameter,
  );
});
