import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  chart,
  databaseRoutes,
  documents,
  inlineTemplate,
  kind,
  renderStep,
} from "./platform.postgresql-chart-support.js";

const backups = ["--set", "databaseBackups=true"];
const roleSplit = ["--set", "databaseRoleSplit=true"];

const fixture = async (name: string) =>
  readFile(
    join(await findRoot(), "tools/kore/integration/platform/fixtures", name),
    "utf8",
  );

const all = (stdout: string, name: string): string[] =>
  documents(stdout).filter((doc) =>
    new RegExp(`^kind: ${name}$`, "m").test(doc),
  );

async function composedCluster(set: string[] = []): Promise<string> {
  const template = inlineTemplate(
    await chart(...set),
    "compose-cloudnative-pg",
  );
  const out = await renderStep(template, 17, undefined, undefined, "standard");
  const cluster = kind(out, "Cluster");
  assert.ok(cluster, "a Cluster is composed");
  return cluster;
}

async function composedRoles(set: string[] = []): Promise<string> {
  const template = inlineTemplate(
    await chart(...set),
    "compose-database-roles",
  );
  return renderStep(template, 17, undefined, undefined, "standard");
}

async function rbac(set: string[] = []): Promise<string> {
  const { stdout } = await promisify(execFile)("helm", [
    "template",
    "rbac",
    join(await findRoot(), "infra/charts/crossplane-postgresql-rbac"),
    ...set,
  ]);
  return stdout;
}

function backupRole(cluster: string): string {
  const role = /- name: app_backup\n((?: {8}.*\n)*)/.exec(cluster);
  assert.ok(role, "the backup role is declared");
  return role[0];
}

test("with database-backups off no backup role is declared and no role step is composed", async () => {
  const stdout = await chart();
  assert.doesNotMatch(stdout, /app_backup|orders-db-backup/);
  assert.doesNotMatch(await composedCluster(), /app_backup/);
});

test("with database-backups on the Cluster declares one backup role that reads all data and holds no write grant", async () => {
  const cluster = await composedCluster([...backups, ...roleSplit]);
  const role = backupRole(cluster);
  assert.match(role, /ensure: present\n/);
  assert.match(role, /login: true\n/);
  assert.match(role, /inRoles: \[pg_read_all_data\]\n/);
  assert.match(role, /passwordSecret: \{name: orders-db-backup\}\n/);
  assert.doesNotMatch(role, /superuser|createdb|createrole|replication/);
  assert.doesNotMatch(role, /inRoles: \[app/);
  assert.equal(
    cluster.match(/- name: app_backup\n/g)?.length,
    1,
    "exactly one backup role",
  );
});

test("with database-backups on and the role split off the Cluster declares only the backup role beside the app owner", async () => {
  const cluster = await composedCluster(backups);
  assert.match(
    cluster,
    /managed:\n {4}roles:\n {6}- name: app_backup\n {8}ensure: present\n {8}login: true\n {8}inRoles: \[pg_read_all_data\]\n {8}passwordSecret: \{name: orders-db-backup\}/,
  );
  assert.doesNotMatch(cluster, /app_ddl|app_dml/);
  assert.match(cluster, /bootstrap: \{initdb: \{database: app, owner: app\}\}/);
});

test("with database-backups on and the role split on the backup role sits beside the DDL and DML roles", async () => {
  const cluster = await composedCluster([...backups, ...roleSplit]);
  assert.match(cluster, /- name: app_ddl\n/);
  assert.match(cluster, /- name: app_dml\n/);
  assert.match(cluster, /- name: app_backup\n/);
  assert.match(cluster, /bootstrap: \{initdb: \{database: app, owner: app\}\}/);
});

test("with database-backups on and database-routes on the Cluster keeps its route target and carries the backup role", async () => {
  const set = [...databaseRoutes, ...backups];
  const cluster = await composedCluster(set);
  backupRole(cluster);
  const out = await renderStep(
    inlineTemplate(await chart(...set), "compose-cloudnative-pg"),
    17,
    undefined,
    undefined,
    "standard",
  );
  assert.match(out, /backendRefs:\n\s+- name: orders-db-rw\n\s+port: 5432/);
});

test("with database-backups on the backup role's password is generated beside the other roles and refreshed at the rotation period", async () => {
  const stdout = await composedRoles([...backups, ...roleSplit]);
  const generator = all(stdout, "Password").find((doc) =>
    doc.includes("name: orders-db-backup-password"),
  );
  assert.ok(generator, "a generator for the backup role is composed");
  assert.match(generator, /length: 48/);
  assert.match(generator, /gotemplating\.fn\.crossplane\.io\/ready: "True"/);
  const secret = all(stdout, "ExternalSecret").find((doc) =>
    doc.includes("  name: orders-db-backup\n"),
  );
  assert.ok(secret, "an ExternalSecret for the backup role is composed");
  assert.match(secret, /refreshInterval: 720h/);
  assert.match(secret, /username: app_backup\n/);
  assert.match(secret, /name: orders-db-backup-password\n/);
  assert.match(secret, /type: kubernetes\.io\/basic-auth/);
  assert.match(secret, /cnpg\.io\/reload: "true"/);
  assert.match(secret, /password: "\{\{ \.password \}\}"/);
  assert.match(secret, /namespace: orders\n/);
});

test("with database-backups on and the role split off the backup password is still generated, and no DDL or DML password is", async () => {
  const stdout = await composedRoles(backups);
  assert.equal(all(stdout, "Password").length, 1);
  assert.equal(all(stdout, "ExternalSecret").length, 1);
  assert.match(stdout, /name: orders-db-backup\n/);
  assert.doesNotMatch(stdout, /orders-db-ddl|orders-db-dml/);
});

test("with database-backups on no rendered object carries a password value or an age identity", async () => {
  const out = [
    await composedCluster([...backups, ...roleSplit]),
    await composedRoles([...backups, ...roleSplit]),
    await composedCluster(backups),
    await composedRoles(backups),
  ].join("\n---\n");
  assert.doesNotMatch(out, /AGE-SECRET-KEY/);
  assert.doesNotMatch(out, /password: (?!"\{\{ \.password \}\}")/);
});

test("with database-backups on the backup role's password Secret is created in the claim's own namespace", async () => {
  const stdout = await composedRoles(backups);
  for (const doc of [
    ...all(stdout, "ExternalSecret"),
    ...all(stdout, "Password"),
  ]) {
    assert.match(doc, /namespace: orders\n/);
  }
});

test("with database-backups on the golden render of the backup role match the golden flag-on render", async () => {
  const cluster = await composedCluster(backups);
  const roles = documents(await composedRoles(backups));
  assert.equal(
    [cluster, ...roles].map((doc) => `---\n${doc}`).join(""),
    await fixture("postgresql-backup-role-flag-on.yaml"),
  );
});

test("with database-backups and the role split on the golden render of the roles match the golden flag-on render", async () => {
  const set = [...backups, ...roleSplit];
  const cluster = await composedCluster(set);
  const roles = documents(await composedRoles(set));
  assert.equal(
    [cluster, ...roles].map((doc) => `---\n${doc}`).join(""),
    await fixture("postgresql-backup-role-split-flag-on.yaml"),
  );
});

test("with database-backups on the RBAC role may create Passwords and ExternalSecrets, the same rights the role split needs", async () => {
  const stdout = await rbac(backups);
  assert.match(stdout, /apiGroups: \[external-secrets\.io\]/);
  assert.match(stdout, /apiGroups: \[generators\.external-secrets\.io\]/);
});

test("with database-backups off the RBAC role gains no External Secrets rule", async () => {
  assert.doesNotMatch(await rbac(), /external-secrets/);
});
