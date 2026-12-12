import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import { clusterIssuers, run } from "./acme-dns01-flag-support.js";

const chartPath = "infra/charts/platform-certificate";

async function renderIssuers(
  solverZone: string | undefined,
): Promise<string[]> {
  const repository = await loadRepository("vps");
  const { stdout } = await run("helm", [
    "template",
    "kore-local-tls",
    join(repository.root, chartPath),
    "--set-json",
    'features={"acme-dns01":true,"acme-issuers":false}',
    "--set-string",
    "gateway.hostname=gateway.nonprod.example.com",
    "--set-string",
    "acmeDns01.zone=nonprod.example.com",
    ...(solverZone === undefined
      ? []
      : ["--set-string", `acmeDns01.solverZone=${solverZone}`]),
    "--set-json",
    'acmeDns01.suborgs=["platform"]',
  ]);
  return clusterIssuers(stdout);
}

test("a platform certificate rendered with no solver zone selects the platform domain, as it did before the solver zone existed", async () => {
  const issuers = await renderIssuers(undefined);
  assert.equal(issuers.length, 2);
  for (const issuer of issuers) {
    assert.match(issuer, /dnsZones:\n\s+- "nonprod\.example\.com"/);
  }
});

test("a platform certificate rendered with a solver zone selects that zone, so a nonprod subdomain's Cloudflare zone is the registrable one", async () => {
  const issuers = await renderIssuers("example.com");
  assert.equal(issuers.length, 2);
  for (const issuer of issuers) {
    assert.match(issuer, /dnsZones:\n\s+- "example\.com"/);
    assert.doesNotMatch(issuer, /nonprod\.example\.com/);
  }
});
