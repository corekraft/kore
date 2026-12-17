import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  featureEnabled,
  findRoot,
  flagEntry,
  loadRepository,
  platformPlan,
  recordOrganizationHostFlag,
} from "../../src/config/index.js";
import {
  goldenPathSignInOrganization,
  goldenPathSignInTarget,
} from "../../src/testing/index.js";
import {
  flagsOn,
  flagsOnByEnvironment,
  overlaysWithFlagsOn,
} from "./flags-on-by-environment-support.js";

const run = promisify(execFile);
const signinFlag = "golden-path-signin";
const service = "undercurrent";
const revision = "c".repeat(40);
const signer = "s";
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
    signer,
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
    signer,
  },
});

async function applicationSetHostTemplate(
  domain: string,
  organization: string,
): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set-string",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set-string",
    `revision=${revision}`,
    "--set-string",
    "environment=nonprod",
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set-string",
    `ingress.platformDomain=${domain}`,
    "--set-string",
    "ingress.gatewayClassName=agentgateway",
    "--set",
    "ingress.recordOrganizationHost=false",
    "--set-string",
    `ingress.platformOrganization=${organization}`,
  ]);
  const match = /- name: ingress\.host\n\s+value: '([^']*)'/.exec(stdout);
  assert.ok(match, "the ApplicationSet renders an ingress.host value");
  return match[1]!;
}

test("with record-organization-host off and golden-path-signin set as flagsOnByEnvironment sets it, the nonprod sign-in host is the ApplicationSet host undercurrent.platform.<domain>", async () => {
  const root = await findRoot();
  const { environment } = await loadRepository("nonprod");
  assert.equal(
    environment.features?.[signinFlag],
    flagsOnByEnvironment.nonprod.includes(signinFlag),
  );
  assert.equal(featureEnabled(environment, recordOrganizationHostFlag), false);
  const { domain, organizationId } = platformPlan(environment);
  const organization = await goldenPathSignInOrganization(
    root,
    environment,
    service,
  );
  assert.equal(organization, organizationId);
  const signin = goldenPathSignInTarget(environment, service, organization);
  const template = await applicationSetHostTemplate(domain, organizationId);
  assert.equal(template, `{{ .metadata.name }}.${organizationId}.${domain}`);
  assert.equal(signin.host, template.replace("{{ .metadata.name }}", service));
  assert.equal(signin.host, `undercurrent.platform.${domain}`);
});

test("golden-path-signin applies to nonprod and prod, and both overlays declare it on only where flagsOnByEnvironment lists it", async () => {
  const { flags } = await loadRepository("nonprod");
  assert.deepEqual(flagEntry(flags, signinFlag)?.applies, [
    "local",
    "vps",
    "managed-example",
    "nonprod",
    "prod",
  ]);
  for (const name of overlaysWithFlagsOn) {
    const repository = await loadRepository(name);
    const listed = flagsOnByEnvironment[name].includes(signinFlag);
    if (name === "prod") {
      assert.ok(
        listed ||
          !flagsOn(repository.environment.features).includes(signinFlag),
        "prod golden-path-signin is on but flagsOnByEnvironment does not list it",
      );
    } else {
      assert.equal(repository.environment.features?.[signinFlag], listed, name);
    }
  }
});
