import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../src/config/index.js";
import { ProcessRunner } from "../src/runtime/index.js";

interface EnvVariable {
  name: string;
  value?: string;
  valueFrom?: { configMapKeyRef?: { name: string; key: string; optional?: boolean } };
}

interface Volume {
  name: string;
  configMap?: { name: string; optional?: boolean };
  emptyDir?: Record<string, never>;
}

interface PodTemplate {
  spec: {
    containers: {
      env: EnvVariable[];
      volumeMounts: { name: string; mountPath: string; readOnly?: boolean }[];
    }[];
    volumes: Volume[];
  };
}

interface Resource {
  apiVersion: string;
  kind: string;
  metadata: { name: string };
  spec?: {
    selector?: unknown;
    action?: string;
    rules?: { from: { source: { principals: string[] } }[] }[];
    template?: PodTemplate;
  };
}

const issuer = ["--set", "callerTokens.issuer=https://keycloak.kore.test/realms/platform"];
const keySet = ["--set", "callerTokens.jwkSetUri=https://keycloak.kore.test/realms/platform/protocol/openid-connect/certs"];
const enabled = ["--set", "callerCheck.enabled=true"];

async function render(set: string[] = []): Promise<Resource[]> {
  const root = await findRoot();
  const { stdout } = await new ProcessRunner().run(
    "helm",
    ["template", "grants-workload", join(root, "apps/grants/charts/workload"), ...set],
    { capture: true },
  );
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Resource | null)
    .filter((document): document is Resource => document !== null);
}

function deployment(resources: Resource[]): PodTemplate {
  const found = resources.find((resource) => resource.kind === "Deployment");
  assert.ok(found, "the chart renders one Deployment");
  return found.spec!.template!;
}

function environment(resources: Resource[]): EnvVariable[] {
  return deployment(resources).spec.containers[0]!.env;
}

function variable(resources: Resource[], name: string): EnvVariable | undefined {
  return environment(resources).find((candidate) => candidate.name === name);
}

function policies(resources: Resource[]): Resource[] {
  return resources.filter((resource) => resource.kind === "AuthorizationPolicy");
}

test("the default render sets GRANTS_CALLERCHECK_ENABLED to false and renders no caller policy and no caller setting", async () => {
  const resources = await render();
  assert.equal(variable(resources, "GRANTS_CALLERCHECK_ENABLED")?.value, "false");
  assert.deepEqual(policies(resources), []);
  assert.equal(variable(resources, "SPRING_APPLICATION_JSON"), undefined);
  assert.equal(variable(resources, "SPRING_CONFIG_ADDITIONAL_LOCATION"), undefined);
  assert.deepEqual(
    deployment(resources).spec.volumes.map((volume) => volume.name),
    ["tmp"],
  );
});

test.each([
  ["GRANTS_CALLERCHECK_ENABLED", enabled, "true"],
  ["GRANTS_CALLERTOKENS_ISSUER", [...issuer, ...keySet], "https://keycloak.kore.test/realms/platform"],
  ["GRANTS_CALLERTOKENS_JWKSETURI", [...issuer, ...keySet], "https://keycloak.kore.test/realms/platform/protocol/openid-connect/certs"],
  ["GRANTS_CALLERTOKENS_PERSONCLIENTS", [...issuer, ...keySet, "--set", "callerTokens.personClients={kore-grants-cli,kore-terminal}"], "kore-grants-cli,kore-terminal"],
])("the chart sets %s to %s", async (name, set, value) => {
  assert.equal(variable(await render(set), name)?.value, value);
});

test("an issuer without a key set address fails the render, and names both values", async () => {
  await assert.rejects(
    render([...enabled, ...issuer]),
    /callerTokens\.issuer is set without callerTokens\.jwkSetUri\. Set both, the issuer and the key set address of its tokens, or neither\./,
  );
});

test("a key set address without an issuer fails the render, and names both values", async () => {
  await assert.rejects(
    render([...enabled, ...keySet]),
    /callerTokens\.jwkSetUri is set without callerTokens\.issuer\. Set both, the issuer and the key set address of its tokens, or neither\./,
  );
});

test("the approver clients of each provider go in SPRING_APPLICATION_JSON, and a provider name keeps its dashes", async () => {
  const providers = `providers={"lanes-tickets":{"approvers":{"clients":["kore-grants-cli"]}}}`;
  const resources = await render(["--set-json", providers]);
  const value = variable(resources, "SPRING_APPLICATION_JSON")?.value;
  assert.deepEqual(JSON.parse(value ?? "null"), {
    grants: { providers: { "lanes-tickets": { approvers: { clients: ["kore-grants-cli"] } } } },
  });
});

test("with no provider, the render sets no SPRING_APPLICATION_JSON", async () => {
  assert.equal(variable(await render(), "SPRING_APPLICATION_JSON"), undefined);
});

test("the approver persons come from the named ConfigMap as an optional application.yaml folder", async () => {
  const resources = await render(["--set", "approverPersonsConfigMap=grants-approver-persons"]);
  assert.equal(variable(resources, "SPRING_CONFIG_ADDITIONAL_LOCATION")?.value, "optional:file:/etc/grants/approvers/");
  assert.deepEqual(
    deployment(resources).spec.volumes.find((volume) => volume.name === "approvers"),
    { name: "approvers", configMap: { name: "grants-approver-persons", optional: true } },
  );
  assert.deepEqual(
    deployment(resources).spec.containers[0]!.volumeMounts.find((mount) => mount.name === "approvers"),
    { name: "approvers", mountPath: "/etc/grants/approvers", readOnly: true },
  );
});

test("with no ConfigMap named, the render mounts no approver volume and reads no approver file", async () => {
  const resources = await render();
  assert.equal(variable(resources, "SPRING_CONFIG_ADDITIONAL_LOCATION"), undefined);
  assert.equal(deployment(resources).spec.volumes.some((volume) => volume.name === "approvers"), false);
});

test("with the check on, the chart renders no security.istio.io object", async () => {
  const resources = await render(enabled);
  assert.deepEqual(
    resources.filter((resource) => resource.apiVersion.startsWith("security.istio.io/")),
    [],
  );
});
