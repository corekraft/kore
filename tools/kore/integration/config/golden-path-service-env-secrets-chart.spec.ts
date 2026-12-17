import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontendImage = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

async function workloadDocs(...set: string[]): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    "--set",
    "service=auth",
    "--set",
    `frontend.image=${frontendImage}`,
    "--set",
    `bff.image=${bff}`,
    "--set",
    "ingress.host=auth.acme.kore.internal",
    "--set",
    "ingress.gatewayClassName=agentgateway",
    "--set",
    "ingress.issuer=kore-local-ca",
    "--set",
    "organization=acme",
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

async function delivery(...set: string[]): Promise<string> {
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
    `templateImages=${JSON.stringify({
      "static-frontend": {
        image: "ghcr.io/o/fe",
        digest: `sha256:${"1".repeat(64)}`,
      },
      "kotlin-bff": {
        image: "ghcr.io/o/bff",
        digest: `sha256:${"2".repeat(64)}`,
      },
    })}`,
    ...set,
  ]);
  return stdout;
}

const oneSecret = [
  "--set-json",
  `envSecrets=${JSON.stringify([
    { env: "LEADS_API_KEY", key: "acme/auth/leads-api-key" },
  ])}`,
];

const ofKind = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));

test("the ApplicationSet passes envSecrets to each workload only while goldenPathServiceEnvSecrets is on", async () => {
  const on = await delivery("--set", "goldenPathServiceEnvSecrets=true");
  expect(on).toMatch(/"envSecrets"/);
  expect(on).toMatch(/"organization"/);
  expect(await delivery()).not.toContain("envSecrets");
});

test("with one envSecrets entry, the workload renders one ExternalSecret that reads the store key into a Secret owned by the service", async () => {
  const docs = await workloadDocs(...oneSecret);
  const externalSecrets = ofKind(docs, "ExternalSecret");
  expect(externalSecrets).toHaveLength(1);
  expect(externalSecrets[0]).toContain("\n  name: auth-env-leads-api-key\n");
  expect(externalSecrets[0]).toContain(
    "    kind: ClusterSecretStore\n    name: platform-secrets\n",
  );
  expect(externalSecrets[0]).toContain("    creationPolicy: Owner\n");
  expect(externalSecrets[0]).toContain(
    '      remoteRef:\n        key: "acme/auth/leads-api-key"',
  );
});

test("with one envSecrets entry, the bff container reads the environment variable from that Secret through secretKeyRef", async () => {
  const docs = await workloadDocs(...oneSecret);
  const bffDeployment = ofKind(docs, "Deployment").find((doc) =>
    doc.includes("\n  name: auth-bff\n"),
  )!;
  expect(bffDeployment).toContain(
    "            - name: LEADS_API_KEY\n              valueFrom:\n                secretKeyRef:\n                  name: auth-env-leads-api-key\n                  key: value\n",
  );
});

test("without envSecrets, the workload renders no ExternalSecret and no secretKeyRef for an environment variable", async () => {
  const docs = await workloadDocs();
  expect(ofKind(docs, "ExternalSecret")).toHaveLength(0);
  expect(docs.join("\n---\n")).not.toContain("auth-env-");
});

test("an envSecrets key under another service's path fails the render and names the service", async () => {
  await expect(
    workloadDocs(
      "--set-json",
      `envSecrets=${JSON.stringify([
        { env: "LEADS_API_KEY", key: "acme/billing/leads-api-key" },
      ])}`,
    ),
  ).rejects.toThrow(/acme\/billing\/leads-api-key.*auth/);
});

test("an envSecrets key under another organization's path fails the render and names the expected path", async () => {
  await expect(
    workloadDocs(
      "--set-json",
      `envSecrets=${JSON.stringify([
        { env: "LEADS_API_KEY", key: "globex/auth/leads-api-key" },
      ])}`,
    ),
  ).rejects.toThrow(/globex\/auth\/leads-api-key.*acme\/auth\//);
});

test("envSecrets with no organization fails the render and names the organization", async () => {
  await expect(
    workloadDocs(
      "--set",
      "organization=",
      "--set-json",
      `envSecrets=${JSON.stringify([
        { env: "LEADS_API_KEY", key: "/auth/leads-api-key" },
      ])}`,
    ),
  ).rejects.toThrow(/organization/);
});

test("an envSecrets key with a . or .. segment fails the render", async () => {
  await expect(
    workloadDocs(
      "--set-json",
      `envSecrets=${JSON.stringify([
        { env: "LEADS_API_KEY", key: "acme/auth/../billing/leads-api-key" },
      ])}`,
    ),
  ).rejects.toThrow(/no empty, \. or \.\. segment/);
});

test("an envSecrets key with a trailing slash fails the render and names the key", async () => {
  await expect(
    workloadDocs(
      "--set-json",
      `envSecrets=${JSON.stringify([
        { env: "LEADS_API_KEY", key: "acme/auth/" },
      ])}`,
    ),
  ).rejects.toThrow(/acme\/auth\/.*no empty, \. or \.\. segment/);
});

test("an envSecrets key with an empty middle segment fails the render and names the key", async () => {
  await expect(
    workloadDocs(
      "--set-json",
      `envSecrets=${JSON.stringify([
        { env: "LEADS_API_KEY", key: "acme/auth//leads-api-key" },
      ])}`,
    ),
  ).rejects.toThrow(
    /acme\/auth\/\/leads-api-key.*no empty, \. or \.\. segment/,
  );
});

test("two envSecrets entries whose names differ only in case fail the render and name the environment variable", async () => {
  await expect(
    workloadDocs(
      "--set-json",
      `envSecrets=${JSON.stringify([
        { env: "API_KEY", key: "acme/auth/one" },
        { env: "api_key", key: "acme/auth/two" },
      ])}`,
    ),
  ).rejects.toThrow(/api_key/);
});
