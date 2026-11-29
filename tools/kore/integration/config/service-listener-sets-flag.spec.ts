import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  featureHelmArgs,
  loadRepository,
  platformHelmArgs,
  validateRepository,
  type Repository,
} from "../../src/config/index.js";

// Docs: docs/decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md
// Docs: docs/decisions/0161-cert-manager-solves-dns-01-through-cloudflare-and-issues-per-suborg-wildcards-behind-acme-dns01.md
// Issue 1634: the Organization composition gates its ListenerSet step on platform-hostname-ownership
// as well, so service-listener-sets must require it. Turned on without it, the step composes
// nothing and nothing says why; validation refuses that combination before any mutation instead.
// The composition owns each suborg's internal wildcard while its three flags are on, so the platform
// certificate chart stops issuing that name then, and issues it in every other configuration.

const run = promisify(execFile);
const chartPath = "infra/charts/platform-certificate";
// The domain is the documentation value example.com, never a real one.
const runTime = { KORE_PLATFORM_DOMAIN: "example.com" };

/** The overlay with the given flags set; every other flag is the overlay's own. */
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

/** The platform certificate chart rendered as kore renders it, with the run-time domain and the suborg names. */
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

/** The names each wildcard Certificate of a render covers, in render order. */
function wildcardNames(rendered: string): string[][] {
  return rendered
    .split(/^---$/m)
    .filter((document) => /^kind: Certificate$/m.test(document))
    .map((document) =>
      [...document.matchAll(/^\s+- "([^"]+)"$/gm)].map((match) => match[1]!),
    )
    .filter((names) => names.some((name) => name.startsWith("*.")));
}

/** The vps overlay with acme-dns01 on and the three listener-set flags set as given. */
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

test("local is not refused for service-listener-sets with platform-hostname-ownership also on", async () => {
  await assert.doesNotReject(
    validateRepository(
      await withFlags({
        "platform-shared-gateway": true,
        "service-listener-sets": true,
        "platform-hostname-ownership": true,
      }),
    ),
  );
});

test("with the three listener-set flags on, each suborg keeps its platform wildcard and loses the internal one, which the Organization composition owns", async () => {
  const rendered = await renderCertificate(
    await vpsWithListenerSets(true, true),
    ["reference", "team-a"],
  );
  assert.deepEqual(wildcardNames(rendered), [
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
    ["*.reference.example.com"],
    ["*.reference.internal.example.com"],
  ]);
});
