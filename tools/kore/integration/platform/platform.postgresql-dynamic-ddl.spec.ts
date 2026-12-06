import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  chart,
  documents,
  inlineTemplate,
  kind,
  renderStep,
} from "./platform.postgresql-chart-support.js";

const roleSplit = ["--set", "databaseRoleSplit=true"];
const dynamicDdl = [...roleSplit, "--set", "dynamicDdlCredential=true"];

const fixture = async (name: string) =>
  readFile(
    join(await findRoot(), "tools/kore/integration/platform/fixtures", name),
    "utf8",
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

async function composedResources(set: string[] = []): Promise<string> {
  const cluster = await composedCluster(set);
  const roles = documents(await composedRoles(set));
  return [cluster, ...roles].map((doc) => `---\n${doc}`).join("");
}

const count = (stdout: string, name: string): number =>
  documents(stdout).filter((doc) =>
    new RegExp(`^kind: ${name}$`, "m").test(doc),
  ).length;

test("with dynamic-ddl-credential on the DDL password generator and ExternalSecret are not composed, and the DML pair still is", async () => {
  const roles = await composedRoles(dynamicDdl);
  assert.equal(count(roles, "Password"), 1, "one generator, for the DML role");
  assert.equal(count(roles, "ExternalSecret"), 1, "one ExternalSecret");
  assert.match(roles, /name: orders-db-dml-password/);
  assert.match(roles, /name: orders-db-dml$/m);
  assert.doesNotMatch(roles, /orders-db-ddl/);
});

test("with dynamic-ddl-credential on no long-lived DDL password is declared for the application namespace", async () => {
  const resources = await composedResources(dynamicDdl);
  assert.doesNotMatch(resources, /orders-db-ddl/);
});

test("with dynamic-ddl-credential on the DDL role stays a member of the owner and declares no password", async () => {
  const cluster = await composedCluster(dynamicDdl);
  assert.match(
    cluster,
    /- name: app_ddl\n {8}ensure: present\n {8}login: true\n {8}inRoles: \[app\]\n {8}disablePassword: true\n {6}- name: app_dml/,
  );
});

test("with dynamic-ddl-credential on the Cluster differs from the database-role-split Cluster only in the DDL role's password line", async () => {
  const withStaticDdl = await composedCluster(roleSplit);
  const withDynamicDdl = await composedCluster(dynamicDdl);
  assert.equal(
    withDynamicDdl,
    withStaticDdl.replace(
      "        passwordSecret: {name: orders-db-ddl}\n",
      "        disablePassword: true\n",
    ),
  );
});

test("with dynamic-ddl-credential on the DML role keeps its generator, ExternalSecret and password Secret unchanged", async () => {
  const staticRoles = documents(await composedRoles(roleSplit));
  const dynamicRoles = documents(await composedRoles(dynamicDdl));
  const dml = (docs: string[]) =>
    docs.filter((doc) => /orders-db-dml/.test(doc));
  assert.deepEqual(dml(dynamicRoles), dml(staticRoles));
});

test("with dynamic-ddl-credential set without database-role-split the composition is byte-identical to the golden flag-off render", async () => {
  assert.equal(
    await chart("--set", "dynamicDdlCredential=true"),
    await fixture("postgresql-api-flag-off.yaml"),
  );
});

test("with dynamic-ddl-credential off the database-role-split resources are byte-identical to the golden flag-on render", async () => {
  assert.equal(
    await composedResources([
      ...roleSplit,
      "--set",
      "dynamicDdlCredential=false",
    ]),
    await fixture("postgresql-role-split-flag-on.yaml"),
  );
});
