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
];
const autoscalingOn = [
  "--set",
  "autoscaling.enabled=true",
  "--set",
  "autoscaling.minReplicas=2",
  "--set",
  "autoscaling.maxReplicas=5",
  "--set",
  "autoscaling.targetCPUUtilizationPercentage=80",
  "--set",
  "resources.requests.cpu=100m",
];
const sharedSessionOn = ["--set", "bffSharedSession=true"];
const safetyOn = ["--set", "safetyDefaults=true"];

const ofKind = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));
const named = (docs: string[], kind: string, name: string) =>
  ofKind(docs, kind).find((doc) => doc.includes(`\n  name: ${name}\n`));

const singleReplicaLabel =
  "    platform.kore.dev/single-replica: sign-in-bff\n";

test("with the shared session off, sign-in and autoscaling on, the BFF keeps one replica, its single-replica label and no autoscaler, as main renders it", async () => {
  const docs = await render(...workload, ...signinOn, ...autoscalingOn);
  const bffDeployment = named(docs, "Deployment", "auth-bff")!;
  expect(bffDeployment).toContain("\n  replicas: 1\n");
  expect(bffDeployment).toContain(singleReplicaLabel);
  expect(named(docs, "HorizontalPodAutoscaler", "auth-bff")).toBeUndefined();
});

test("with the shared session off, sign-in and autoscaling on, the frontend carries no replica count and its autoscaler renders", async () => {
  const docs = await render(...workload, ...signinOn, ...autoscalingOn);
  const frontendDeployment = named(docs, "Deployment", "auth-frontend")!;
  expect(frontendDeployment).not.toContain("replicas:");
  expect(frontendDeployment).not.toContain("platform.kore.dev/single-replica");
  expect(named(docs, "HorizontalPodAutoscaler", "auth-frontend")).toBeDefined();
});

test("with the shared session off, sign-in on renders no database claim and no datasource variable, so the signed-in render carries only main's in-memory session", async () => {
  const docs = await render(...workload, ...signinOn, ...autoscalingOn);
  expect(ofKind(docs, "PostgreSQLInstance")).toHaveLength(0);
  expect(docs.join("\n---\n")).not.toMatch(
    /SESSION_DB|SPRING_DATASOURCE|auth-db/,
  );
});

test("with the shared session on, sign-in and autoscaling on, the BFF carries no replica count, no single-replica label, and its autoscaler renders at two replicas", async () => {
  const docs = await render(
    ...workload,
    ...signinOn,
    ...autoscalingOn,
    ...sharedSessionOn,
  );
  const bffDeployment = named(docs, "Deployment", "auth-bff")!;
  expect(bffDeployment).not.toContain("replicas:");
  expect(bffDeployment).not.toContain("platform.kore.dev/single-replica");
  expect(named(docs, "HorizontalPodAutoscaler", "auth-bff")).toContain(
    "  minReplicas: 2\n",
  );
});

test("with the shared session on and safety defaults on, the BFF runs two replicas like the frontend", async () => {
  const docs = await render(
    ...workload,
    ...signinOn,
    ...sharedSessionOn,
    ...safetyOn,
  );
  for (const name of ["auth-bff", "auth-frontend"]) {
    expect(named(docs, "Deployment", name), name).toContain(
      "\n  replicas: 2\n",
    );
    expect(named(docs, "Deployment", name), name).not.toContain(
      "platform.kore.dev/single-replica",
    );
  }
});

test("with the shared session on and sign-in on, the BFF reads its session database from the claim", async () => {
  const docs = await render(...workload, ...signinOn, ...sharedSessionOn);
  expect(ofKind(docs, "PostgreSQLInstance")).toHaveLength(1);
  expect(named(docs, "Deployment", "auth-bff")).toContain(
    "            - name: SPRING_DATASOURCE_URL\n",
  );
});

test("with the shared session on but sign-in off, the workload renders no database claim, no datasource variable and no single-replica label", async () => {
  const docs = await render(...workload, ...sharedSessionOn);
  expect(ofKind(docs, "PostgreSQLInstance")).toHaveLength(0);
  expect(docs.join("\n---\n")).not.toMatch(
    /SESSION_DB|SPRING_DATASOURCE|auth-db|platform.kore.dev\/single-replica/,
  );
});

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

test("the ApplicationSet passes bffSharedSession to each workload only while golden-path-bff-shared-session is on", async () => {
  expect(await delivery("--set", "bffSharedSession=true")).toMatch(
    /name: bffSharedSession\s+value: "true"/,
  );
  expect(await delivery()).not.toContain("bffSharedSession");
});

test("the ApplicationSet passes features.golden-path-session-claim-prune-guard to each workload only while the prune guard is on", async () => {
  expect(
    await delivery("--set", "goldenPathSessionClaimPruneGuard=true"),
  ).toMatch(
    /name: features\.golden-path-session-claim-prune-guard\s+value: "true"/,
  );
  expect(await delivery()).not.toContain(
    "golden-path-session-claim-prune-guard",
  );
});
