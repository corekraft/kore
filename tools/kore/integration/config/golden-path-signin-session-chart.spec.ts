import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontendImage = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

async function render(...set: string[]): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const workload = [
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
];
const signinOn = [
  "--set",
  "signin.enabled=true",
  "--set-string",
  "signin.issuerUri=https://keycloak.kore.internal/realms/platform",
  "--set",
  "bffSharedSession=true",
];

const signinOnSharedSessionOff = [
  "--set",
  "signin.enabled=true",
  "--set-string",
  "signin.issuerUri=https://keycloak.kore.internal/realms/platform",
];

const driver = ["jdbc", "postgresql"].join(":");

const ofKind = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));
const named = (docs: string[], kind: string, name: string) =>
  ofKind(docs, kind).find((doc) => doc.includes(`\n  name: ${name}\n`));

test("with golden-path-signin and bffSharedSession=true the workload claims one PostgreSQLInstance for the Service, standard class and not retained", async () => {
  const docs = await render(...workload, ...signinOn);
  const claims = ofKind(docs, "PostgreSQLInstance");
  expect(claims).toHaveLength(1);
  const claim = claims[0]!;
  expect(claim).toContain("apiVersion: platform.kore.dev/v1alpha1\n");
  expect(claim).toContain("metadata:\n  name: auth-db\n");
  expect(claim).toContain("  serviceClass: standard\n");
  expect(claim).toContain("  connectionSecretName: auth-db-connection\n");
  expect(claim).toContain("  retentionPolicy: Delete\n");
  expect(claim).toMatch(/  storageSize: 1Gi\n/);
  expect(claim).toMatch(/  compatibilityVersion: 17\n/);
});

test("with golden-path-signin and bffSharedSession=true only the BFF reads its datasource from the claim's connection output by reference", async () => {
  const docs = await render(...workload, ...signinOn);
  const bffDeployment = named(docs, "Deployment", "auth-bff")!;
  for (const [variable, secret, key] of [
    ["SESSION_DB_HOST", "auth-db-connection", "host"],
    ["SESSION_DB_PORT", "auth-db-connection", "port"],
    ["SESSION_DB_NAME", "auth-db-connection", "database"],
    ["SESSION_DB_SSLMODE", "auth-db-connection", "sslmode"],
    ["SPRING_DATASOURCE_USERNAME", "auth-db-connection", "username"],
    ["SPRING_DATASOURCE_PASSWORD", "auth-db-app", "password"],
  ] as const) {
    expect(bffDeployment).toContain(`            - name: ${variable}
              valueFrom:
                secretKeyRef:
                  name: ${secret}
                  key: ${key}
`);
  }
  expect(bffDeployment).toContain(
    `            - name: SPRING_DATASOURCE_URL\n              value: "${driver}://$(SESSION_DB_HOST):$(SESSION_DB_PORT)/$(SESSION_DB_NAME)?sslmode=$(SESSION_DB_SSLMODE)" # trufflehog:ignore\n`,
  );
  expect(named(docs, "Deployment", "auth-frontend")).not.toMatch(
    /SESSION_DB|SPRING_DATASOURCE/,
  );
});

test("with bffSharedSession=true a variable the datasource URL expands is defined before the URL", async () => {
  const docs = await render(...workload, ...signinOn);
  const bffDeployment = named(docs, "Deployment", "auth-bff")!;
  const url = bffDeployment.indexOf("name: SPRING_DATASOURCE_URL");
  for (const variable of [
    "SESSION_DB_HOST",
    "SESSION_DB_PORT",
    "SESSION_DB_NAME",
    "SESSION_DB_SSLMODE",
  ]) {
    const at = bffDeployment.indexOf(`name: ${variable}\n`);
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(url);
  }
});

test("with golden-path-signin and bffSharedSession=true the rendered output carries no database password value, only the reference to it", async () => {
  const docs = await render(...workload, ...signinOn);
  expect(docs.join("\n---\n")).not.toMatch(
    /SPRING_DATASOURCE_PASSWORD\n\s+value:/,
  );
  expect(docs.join("\n---\n")).not.toMatch(/\bpassword:\s*\S/i);
});

test("with golden-path-signin and bffSharedSession=true the database claim takes its size and version from the chart values", async () => {
  const docs = await render(
    ...workload,
    ...signinOn,
    "--set",
    "database.storageSize=2Gi",
    "--set",
    "database.compatibilityVersion=18",
  );
  const claim = ofKind(docs, "PostgreSQLInstance")[0]!;
  expect(claim).toMatch(/  storageSize: 2Gi\n/);
  expect(claim).toMatch(/  compatibilityVersion: 18\n/);
});

test("with golden-path-signin and bffSharedSession unset the BFF keeps in-memory sessions: no database claim, no datasource variable and no shared-session flag", async () => {
  const docs = await render(...workload, ...signinOnSharedSessionOff);
  expect(ofKind(docs, "PostgreSQLInstance")).toHaveLength(0);
  const bffDeployment = named(docs, "Deployment", "auth-bff")!;
  expect(bffDeployment).toContain(
    `            - name: GOLDEN_PATH_SIGNIN\n              value: "true"\n`,
  );
  expect(bffDeployment).not.toMatch(
    /SESSION_DB|SPRING_DATASOURCE|GOLDEN_PATH_BFF_SHARED_SESSION/,
  );
});

test("with bffSharedSession=true the BFF gets GOLDEN_PATH_BFF_SHARED_SESSION=true, the flag its session store checks, and the frontend does not", async () => {
  const docs = await render(...workload, ...signinOn);
  expect(named(docs, "Deployment", "auth-bff")).toContain(
    `            - name: GOLDEN_PATH_BFF_SHARED_SESSION\n              value: "true"\n`,
  );
  expect(named(docs, "Deployment", "auth-frontend")).not.toMatch(
    /GOLDEN_PATH_BFF_SHARED_SESSION/,
  );
});

test("with golden-path-signin off and bffSharedSession unset the workload renders no database claim, no datasource variable and no shared-session flag", async () => {
  const docs = await render(...workload);
  expect(ofKind(docs, "PostgreSQLInstance")).toHaveLength(0);
  expect(docs.join("\n---\n")).not.toMatch(
    /PostgreSQLInstance|SESSION_DB|SPRING_DATASOURCE|auth-db|GOLDEN_PATH_BFF_SHARED_SESSION/,
  );
});
