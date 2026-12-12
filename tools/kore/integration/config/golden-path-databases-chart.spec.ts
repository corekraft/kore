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
const sharedSessionOn = ["--set", "bffSharedSession=true"];
const pruneGuardOn = [
  "--set",
  "features.golden-path-session-claim-prune-guard=true",
];
const databases = (...entries: object[]) => [
  "--set-json",
  `databases=${JSON.stringify(entries)}`,
];

const authDb = {
  name: "auth-db",
  version: 17,
  size: "1Gi",
  retentionPolicy: "Retain",
};
const reportsDb = {
  name: "auth-db-reports",
  version: 16,
  size: "2Gi",
  retentionPolicy: "Delete",
};
const migrationOn = [
  "--set",
  "migration.enabled=true",
  "--set",
  "features.app-delivery=true",
  "--set-json",
  'migration.command=["node","src/migrate-main.ts"]',
  "--set",
  "migration.credentialSecret.name=auth-db-ddl",
  "--set",
  "migration.connectionSecret.name=auth-db-connection",
];
const retained =
  "    argocd.argoproj.io/sync-options: Prune=false,Delete=false";
const claimWave = '    argocd.argoproj.io/sync-wave: "-6"';
const databaseVariables = [
  "SESSION_DB_HOST",
  "SESSION_DB_PORT",
  "SESSION_DB_NAME",
  "SESSION_DB_SSLMODE",
  "SPRING_DATASOURCE_URL",
  "SPRING_DATASOURCE_USERNAME",
  "SPRING_DATASOURCE_PASSWORD",
];

const ofKind = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));
const named = (docs: string[], kind: string, name: string) =>
  ofKind(docs, kind).find((doc) => doc.includes(`\n  name: ${name}\n`));
const occurrences = (text: string, needle: string) =>
  text.split(needle).length - 1;
const claimAnnotations = (docs: string[], name: string) =>
  /^ {2}annotations:\n((?: {4}.*\n)+)/m
    .exec(named(docs, "PostgreSQLInstance", name)!)?.[1]
    ?.trimEnd();

test("a Service with no databases entry renders no database claim", async () => {
  const docs = await render(...workload);
  expect(ofKind(docs, "PostgreSQLInstance")).toHaveLength(0);
});

test("one databases entry renders one PostgreSQLInstance named after the entry, with its connection Secret, size, version, retention and the annotation that keeps it through a sync", async () => {
  const docs = await render(...workload, ...databases(authDb));
  const claims = ofKind(docs, "PostgreSQLInstance");
  expect(claims).toHaveLength(1);
  const claim = named(docs, "PostgreSQLInstance", "auth-db")!;
  expect(claim).toContain("\n  name: auth-db\n");
  expect(claim).toContain("    app.kubernetes.io/part-of: auth\n");
  expect(claim).toContain(
    "    argocd.argoproj.io/sync-options: Prune=false,Delete=false\n",
  );
  expect(claim).toContain("\n  serviceClass: standard\n");
  expect(claim).toContain("\n  storageSize: 1Gi\n");
  expect(claim).toContain("\n  compatibilityVersion: 17\n");
  expect(claim).toContain("\n  connectionSecretName: auth-db-connection\n");
  expect(claim).toContain("\n  retentionPolicy: Retain\n");
});

test("a databases entry of 50 characters, the limit, renders its claim", async () => {
  const name = `auth-db-${"x".repeat(42)}`;
  expect(name).toHaveLength(50);
  const docs = await render(...workload, ...databases({ ...authDb, name }));
  expect(named(docs, "PostgreSQLInstance", name)).toBeDefined();
});

test("with sign-in off, the BFF reads its database variables from the primary entry's Secrets and gets no session variable, and the frontend gets none", async () => {
  const docs = await render(...workload, ...databases(authDb));
  const bffDeployment = named(docs, "Deployment", "auth-bff")!;
  for (const variable of databaseVariables) {
    expect(bffDeployment, variable).toContain(`- name: ${variable}\n`);
  }
  expect(bffDeployment).toContain("name: auth-db-connection");
  expect(bffDeployment).toContain("name: auth-db-app");
  expect(bffDeployment).not.toContain("GOLDEN_PATH_BFF_SHARED_SESSION");
  expect(bffDeployment).not.toContain("GOLDEN_PATH_SIGNIN");
  const frontendDeployment = named(docs, "Deployment", "auth-frontend")!;
  expect(frontendDeployment).not.toMatch(/SPRING_DATASOURCE|SESSION_DB/);
});

test("with sign-in on and the shared session off, the BFF gets its sign-in variables and the database variables but no session variable", async () => {
  const docs = await render(...workload, ...signinOn, ...databases(authDb));
  expect(ofKind(docs, "PostgreSQLInstance")).toHaveLength(1);
  const bffDeployment = named(docs, "Deployment", "auth-bff")!;
  expect(bffDeployment).toContain("- name: GOLDEN_PATH_SIGNIN\n");
  for (const variable of databaseVariables) {
    expect(bffDeployment, variable).toContain(`- name: ${variable}\n`);
  }
  expect(bffDeployment).not.toContain("GOLDEN_PATH_BFF_SHARED_SESSION");
});

test("with sign-in and the shared session on, the primary entry's claim replaces the session claim, carries the entry's retention, and each BFF variable is set once", async () => {
  const docs = await render(
    ...workload,
    ...signinOn,
    ...sharedSessionOn,
    ...databases(authDb),
  );
  const claims = ofKind(docs, "PostgreSQLInstance");
  expect(claims).toHaveLength(1);
  expect(named(docs, "PostgreSQLInstance", "auth-db")).toContain(
    "\n  retentionPolicy: Retain\n",
  );
  const bffDeployment = named(docs, "Deployment", "auth-bff")!;
  for (const variable of [
    ...databaseVariables,
    "GOLDEN_PATH_BFF_SHARED_SESSION",
  ]) {
    expect(occurrences(bffDeployment, `- name: ${variable}\n`), variable).toBe(
      1,
    );
  }
});

test("two entries render two claims, and the BFF reads its variables from the primary entry only", async () => {
  const docs = await render(...workload, ...databases(authDb, reportsDb));
  const claims = ofKind(docs, "PostgreSQLInstance");
  expect(claims).toHaveLength(2);
  expect(named(docs, "PostgreSQLInstance", "auth-db")).toContain(
    "\n  connectionSecretName: auth-db-connection\n",
  );
  const reports = named(docs, "PostgreSQLInstance", "auth-db-reports")!;
  expect(reports).toContain(
    "\n  connectionSecretName: auth-db-reports-connection\n",
  );
  expect(reports).toContain("\n  compatibilityVersion: 16\n");
  expect(reports).toContain("\n  storageSize: 2Gi\n");
  expect(reports).toContain("\n  retentionPolicy: Delete\n");
  const bffDeployment = named(docs, "Deployment", "auth-bff")!;
  expect(bffDeployment).toContain("name: auth-db-connection");
  expect(bffDeployment).not.toContain("auth-db-reports");
});

test("with only a non-primary entry, sign-in and the shared session on, that claim and the session claim both render, and the BFF reads the session claim", async () => {
  const docs = await render(
    ...workload,
    ...signinOn,
    ...sharedSessionOn,
    ...databases(reportsDb),
  );
  const claims = ofKind(docs, "PostgreSQLInstance");
  expect(claims).toHaveLength(2);
  expect(named(docs, "PostgreSQLInstance", "auth-db")).toContain(
    "\n  retentionPolicy: Delete\n",
  );
  expect(named(docs, "PostgreSQLInstance", "auth-db-reports")).toBeDefined();
  const bffDeployment = named(docs, "Deployment", "auth-bff")!;
  expect(bffDeployment).toContain("name: auth-db-connection");
  expect(bffDeployment).not.toContain("auth-db-reports");
});

test("an entry named neither as the primary nor under it fails the render, so no claim can take another object's name", async () => {
  await expect(
    render(...workload, ...databases({ ...authDb, name: "reports" })),
  ).rejects.toThrow('must be named "auth-db"');
});

test("an entry name longer than 50 characters fails the render", async () => {
  const name = `auth-db-${"x".repeat(43)}`;
  expect(name).toHaveLength(51);
  await expect(
    render(...workload, ...databases({ ...authDb, name })),
  ).rejects.toThrow("is 51 characters");
});

test("two entries with the same name fail the render", async () => {
  await expect(
    render(...workload, ...databases(authDb, authDb)),
  ).rejects.toThrow('lists "auth-db" twice');
});

test("an entry without a size fails the schema check, so no claim renders without a storage size", async () => {
  const { size: _size, ...withoutSize } = authDb;
  await expect(render(...workload, ...databases(withoutSize))).rejects.toThrow(
    "missing property 'size'",
  );
});

test("the database claim syncs before the migration hook, which reaches the database through the claim's connection Secret", async () => {
  const docs = await render(...workload, ...migrationOn, ...databases(authDb));
  expect(claimAnnotations(docs, "auth-db")).toBe(`${retained}\n${claimWave}`);
  const migrate = named(docs, "Job", "auth-migrate")!;
  expect(migrate).toContain("    argocd.argoproj.io/hook: Sync\n");
  expect(migrate).toContain('    argocd.argoproj.io/sync-wave: "-1"\n');
  expect(migrate).toContain(
    "- {name: PGHOST, valueFrom: {secretKeyRef: {name: auth-db-connection, key: host}}}\n",
  );
});

test("only the primary claim takes the early wave, so a suffix claim keeps the default wave", async () => {
  const docs = await render(
    ...workload,
    ...migrationOn,
    ...databases(authDb, reportsDb),
  );
  expect(claimAnnotations(docs, "auth-db")).toBe(`${retained}\n${claimWave}`);
  expect(claimAnnotations(docs, "auth-db-reports")).toBe(retained);
});

const sessionDocs = (...set: string[]) =>
  render(...workload, ...signinOn, ...sharedSessionOn, ...set);
const sessionClaim = async (...set: string[]) =>
  claimAnnotations(await sessionDocs(...set), "auth-db");

test("with the migration off a claim takes no sync wave from an entry, and the shared session's claim takes none with the prune guard off", async () => {
  expect(
    claimAnnotations(
      await render(...workload, ...databases(authDb)),
      "auth-db",
    ),
  ).toBe(retained);
  expect(await sessionClaim()).toBeUndefined();
});

test("with the prune guard on, the shared session's claim keeps Prune=false and Delete=false with the migration off, so a pruned record never reaches its database", async () => {
  expect(await sessionClaim(...pruneGuardOn)).toBe(retained);
});

test("with the prune guard off, the shared session's claim takes the early wave and no other annotation, as main renders it", async () => {
  expect(await sessionClaim(...migrationOn)).toBe(claimWave);
});

test("with the prune guard on, the shared session's claim keeps Prune=false and Delete=false before the early wave, and satisfies the migration alone", async () => {
  const docs = await sessionDocs(...pruneGuardOn, ...migrationOn);
  expect(ofKind(docs, "PostgreSQLInstance")).toHaveLength(1);
  expect(claimAnnotations(docs, "auth-db")).toBe(`${retained}\n${claimWave}`);
});

test("no Deployment or Service takes a sync wave, so the workload rolls out after every hook", async () => {
  const docs = await render(...workload, ...migrationOn, ...databases(authDb));
  const workloads = [...ofKind(docs, "Deployment"), ...ofKind(docs, "Service")];
  expect(workloads).toHaveLength(4);
  for (const doc of workloads) {
    expect(doc).not.toContain("sync-wave");
  }
});

test.each([
  { name: "no databases entry", set: [] },
  { name: "only a suffix entry", set: databases(reportsDb) },
  { name: "sign-in without the shared session", set: signinOn },
  { name: "the shared session without sign-in", set: sharedSessionOn },
])(
  "a migration with $name is refused, because the chart renders no claim for the database it migrates",
  async ({ set }) => {
    await expect(render(...workload, ...migrationOn, ...set)).rejects.toThrow(
      "migration.enabled needs the database auth-db: add a spec.databases entry named auth-db",
    );
  },
);

test("a migration with the connection Secret name of another database is refused, so the Job never migrates that database or waits for a Secret that no claim writes", async () => {
  await expect(
    render(
      ...workload,
      ...migrationOn,
      ...databases(authDb, reportsDb),
      "--set",
      "migration.connectionSecret.name=auth-db-reports-connection",
    ),
  ).rejects.toThrow(
    "migration.connectionSecret.name must be auth-db-connection, the connection Secret of the database claim auth-db",
  );
});
