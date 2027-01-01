import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);

const templateName = "platform-secret-writers.yaml";
const enabled = [
  "--set",
  "platformSecretWriters.enabled=true",
  "--set",
  "platformSecretWriters.clientId=kore-secret-writers-test",
  "--set",
  "platformSecretWriters.audience=secret-writers-test",
];

async function chartDirectory(): Promise<string> {
  return join(await findRoot(), "infra/charts/platform-keycloak");
}

async function render(chartDir: string, set: string[] = []): Promise<string> {
  const repository = await loadRepository("local");
  const { stdout } = await run("helm", [
    "template",
    "kore-platform-keycloak",
    chartDir,
    "--namespace",
    "keycloak",
    ...platformHelmArgs(repository.environment, "kore-platform-keycloak"),
    ...set,
  ]);
  return stdout;
}

const documents = (rendered: string): string[] => rendered.split(/^---$/m);

const objectNamed = (rendered: string, kind: string, name: string): string =>
  documents(rendered).find(
    (part) =>
      new RegExp(`^kind: ${kind}$`, "m").test(part) &&
      new RegExp(`^  name: ${name}$`, "m").test(part),
  ) ?? "";

const fieldOf = (document: string, field: string): string | undefined =>
  new RegExp(`^[ \\t]+${field}: (.+)$`, "m").exec(document)?.[1]?.trim();

test("with the flag off the render holds none of the secret writers objects, so nothing reaches a cluster", async () => {
  const rendered = await render(await chartDirectory());
  assert.equal(rendered.includes("platform-secret-writers"), false);
});

test("with the flag off the render equals the render of the chart without this template, so the render stays what main renders", async () => {
  const chartDir = await chartDirectory();
  const scratch = await mkdtemp(join(tmpdir(), "platform-keycloak-main-"));
  try {
    const withoutTemplate = join(scratch, "platform-keycloak");
    await cp(chartDir, withoutTemplate, { recursive: true });
    await rm(join(withoutTemplate, "templates", templateName));
    assert.equal(await render(chartDir), await render(withoutTemplate));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test("with the flag on the render holds the platform-secret-writers group in the platform realm", async () => {
  const group = objectNamed(
    await render(await chartDirectory(), enabled),
    "Group",
    "platform-secret-writers",
  );
  assert.match(
    group,
    /^apiVersion: group\.keycloak\.m\.crossplane\.io\/v1alpha1$/m,
  );
  assert.match(
    group,
    /^  forProvider:\n    realmId: platform\n    name: platform-secret-writers$/m,
  );
});

test("with the flag on the client is a public device-code client with service accounts, standard flow, direct grants and full scope off", async () => {
  const client = objectNamed(
    await render(await chartDirectory(), enabled),
    "Client",
    "platform-secret-writers",
  );
  assert.equal(fieldOf(client, "clientId"), "kore-secret-writers-test");
  assert.deepEqual(
    {
      accessType: fieldOf(client, "accessType"),
      serviceAccountsEnabled: fieldOf(client, "serviceAccountsEnabled"),
      standardFlowEnabled: fieldOf(client, "standardFlowEnabled"),
      directAccessGrantsEnabled: fieldOf(client, "directAccessGrantsEnabled"),
      fullScopeAllowed: fieldOf(client, "fullScopeAllowed"),
      oauth2DeviceAuthorizationGrantEnabled: fieldOf(
        client,
        "oauth2DeviceAuthorizationGrantEnabled",
      ),
    },
    {
      accessType: "PUBLIC",
      serviceAccountsEnabled: "false",
      standardFlowEnabled: "false",
      directAccessGrantsEnabled: "false",
      fullScopeAllowed: "false",
      oauth2DeviceAuthorizationGrantEnabled: "true",
    },
  );
});

test("with disabled true the render sets the client to enabled false and changes no other object", async () => {
  const chartDir = await chartDirectory();
  const on = await render(chartDir, enabled);
  const off = await render(chartDir, [
    ...enabled,
    "--set",
    "platformSecretWriters.disabled=true",
  ]);
  const client = objectNamed(on, "Client", "platform-secret-writers");
  assert.equal(fieldOf(client, "enabled"), "true");
  assert.equal(
    off,
    on.replace(
      client,
      client.replace("    enabled: true\n", "    enabled: false\n"),
    ),
  );
});

test("with the flag on the audience mapper adds the configured audience to the secret writers client", async () => {
  const mapper = objectNamed(
    await render(await chartDirectory(), enabled),
    "AudienceProtocolMapper",
    "platform-secret-writers-audience",
  );
  assert.equal(
    fieldOf(mapper, "includedCustomAudience"),
    "secret-writers-test",
  );
  assert.match(mapper, /clientIdRef:\n\s+name: platform-secret-writers\n/);
});

test("with the flag on the group mapper puts the bare group name in the token under the groups claim, with fullPath false", async () => {
  const mapper = objectNamed(
    await render(await chartDirectory(), enabled),
    "GroupMembershipProtocolMapper",
    "platform-secret-writers-groups",
  );
  assert.match(
    mapper,
    /^apiVersion: openidgroup\.keycloak\.m\.crossplane\.io\/v1alpha1$/m,
  );
  assert.equal(fieldOf(mapper, "claimName"), "groups");
  assert.equal(fieldOf(mapper, "fullPath"), "false");
  assert.match(mapper, /clientIdRef:\n\s+name: platform-secret-writers\n/);
});

test("with the flag on and clientId empty the render refuses and names platformSecretWriters.clientId", async () => {
  await assert.rejects(
    render(await chartDirectory(), [
      "--set",
      "platformSecretWriters.enabled=true",
      "--set",
      "platformSecretWriters.audience=secret-writers-test",
    ]),
    (error: Error & { stderr?: string }) => {
      assert.match(
        error.stderr ?? "",
        /platformSecretWriters\.clientId is empty/,
      );
      return true;
    },
  );
});

test("with disabled true and clientId empty the render refuses and names platformSecretWriters.clientId", async () => {
  await assert.rejects(
    render(await chartDirectory(), [
      "--set",
      "platformSecretWriters.disabled=true",
      "--set",
      "platformSecretWriters.audience=secret-writers-test",
    ]),
    (error: Error & { stderr?: string }) => {
      assert.match(
        error.stderr ?? "",
        /platformSecretWriters\.clientId is empty/,
      );
      return true;
    },
  );
});

test("with the flag on and audience empty the render refuses and names platformSecretWriters.audience", async () => {
  await assert.rejects(
    render(await chartDirectory(), [
      "--set",
      "platformSecretWriters.enabled=true",
      "--set",
      "platformSecretWriters.clientId=kore-secret-writers-test",
    ]),
    (error: Error & { stderr?: string }) => {
      assert.match(
        error.stderr ?? "",
        /platformSecretWriters\.audience is empty/,
      );
      return true;
    },
  );
});
