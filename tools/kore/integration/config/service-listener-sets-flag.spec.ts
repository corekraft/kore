import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  featureHelmArgs,
  loadRepository,
  platformHelmArgs,
  requiredFlags,
  validateRepository,
  type Repository,
} from "../../src/config/index.js";

const run = promisify(execFile);
const chartPath = "infra/charts/platform-certificate";
const runTime = { KORE_PLATFORM_DOMAIN: "example.com" };

async function withFlags(
  features: Record<string, boolean>,
  name = "local",
): Promise<Repository> {
  const base = await loadRepository(name);
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, ...features },
    },
  };
}

async function renderCertificate(
  repository: Repository,
  suborgs: readonly string[],
): Promise<string> {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-local-tls",
  )!;
  const { stdout } = await run("helm", [
    "template",
    component.name,
    join(repository.root, chartPath),
    "--namespace",
    component.namespace,
    ...featureHelmArgs(repository.environment),
    ...platformHelmArgs(
      repository.environment,
      component.name,
      runTime,
      suborgs,
    ),
  ]);
  return stdout;
}

function wildcardNames(rendered: string): string[][] {
  return rendered
    .split(/^---$/m)
    .filter((document) => /^kind: Certificate$/m.test(document))
    .map((document) =>
      [...document.matchAll(/^\s+- "([^"]+)"$/gm)].map((match) => match[1]!),
    )
    .filter((names) => names.some((name) => name.startsWith("*.")));
}

function vpsWithListenerSets(
  tenancy: boolean,
  listenerSets: boolean,
): Promise<Repository> {
  return withFlags(
    {
      "acme-dns01": true,
      "suborg-tenancy": tenancy,
      "platform-hostname-ownership": listenerSets,
      "service-listener-sets": listenerSets,
    },
    "vps",
  );
}

test("local refuses service-listener-sets on while platform-hostname-ownership is off, naming both flags and the fix", async () => {
  await assert.rejects(
    validateRepository(
      await withFlags({
        "platform-shared-gateway": true,
        "service-listener-sets": true,
        "platform-hostname-ownership": false,
      }),
    ),
    /flag service-listener-sets is on in the local overlay but requires platform-hostname-ownership, which is off there/,
  );
});

test("the real manifest requires platform-shared-gateway, platform-hostname-ownership and suborg-tenancy for service-listener-sets", async () => {
  const { flags } = await loadRepository("local");
  assert.deepEqual(requiredFlags(flags, "service-listener-sets"), [
    "platform-shared-gateway",
    "platform-hostname-ownership",
    "suborg-tenancy",
  ]);
});

test("local refuses service-listener-sets on while suborg-tenancy is off, naming the flag to turn on", async () => {
  await assert.rejects(
    validateRepository(
      await withFlags({
        "platform-shared-gateway": true,
        "service-listener-sets": true,
        "platform-hostname-ownership": true,
        "suborg-tenancy": false,
      }),
    ),
    /flag service-listener-sets is on in the local overlay but requires suborg-tenancy, which is off there/,
  );
});

test("local is not refused for service-listener-sets with platform-hostname-ownership and suborg-tenancy also on", async () => {
  await assert.doesNotReject(
    validateRepository(
      await withFlags({
        "platform-shared-gateway": true,
        "service-listener-sets": true,
        "platform-hostname-ownership": true,
        "policy-inventory": true,
        "suborg-tenancy": true,
      }),
    ),
  );
});

test("with the three listener-set flags on, platform and each suborg keep only their outer wildcard: the Organization composition owns each suborg's internal one and makes none for the root organization platform", async () => {
  const rendered = await renderCertificate(
    await vpsWithListenerSets(true, true),
    ["reference", "team-a"],
  );
  assert.deepEqual(wildcardNames(rendered), [
    ["*.platform.example.com"],
    ["*.reference.example.com"],
    ["*.team-a.example.com"],
  ]);
});

test("with service-listener-sets on but suborg-tenancy off, no composition issues the internal wildcard, so the platform chart still does (one owner in every configuration)", async () => {
  const rendered = await renderCertificate(
    await vpsWithListenerSets(false, true),
    ["reference"],
  );
  assert.deepEqual(wildcardNames(rendered), [
    ["*.platform.example.com"],
    ["*.platform.internal.example.com"],
    ["*.reference.example.com"],
    ["*.reference.internal.example.com"],
  ]);
});

test("with the listener-set flags off, the platform chart issues both wildcards for each suborg, as it did before", async () => {
  const rendered = await renderCertificate(
    await vpsWithListenerSets(true, false),
    ["reference"],
  );
  assert.deepEqual(wildcardNames(rendered), [
    ["*.platform.example.com"],
    ["*.platform.internal.example.com"],
    ["*.reference.example.com"],
    ["*.reference.internal.example.com"],
  ]);
});
