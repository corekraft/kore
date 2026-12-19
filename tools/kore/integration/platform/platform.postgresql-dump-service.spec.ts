import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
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
const serviceClassInstances = ["--set", "serviceClassInstances=true"];

const fixture = async (name: string) =>
  readFile(
    join(await findRoot(), "tools/kore/integration/platform/fixtures", name),
    "utf8",
  );

const replicaGolden = `---
apiVersion: v1
kind: Service
metadata:
  name: orders-db-dump
  namespace: orders
  annotations:
    gotemplating.fn.crossplane.io/composition-resource-name: dump-service
    gotemplating.fn.crossplane.io/ready: "True"
spec:
  selector:
    cnpg.io/cluster: orders-db
    cnpg.io/instanceRole: replica
  ports:
    - name: postgres
      port: 5432
      targetPort: 5432
`;

const services = (stdout: string): string[] =>
  documents(stdout).filter((doc) => /^kind: Service$/m.test(doc));

async function composedDumpServices(
  set: string[] = [],
  serviceClass = "development",
): Promise<string> {
  const template = inlineTemplate(await chart(...set), "compose-dump-service");
  return renderStep(template, 17, undefined, undefined, serviceClass);
}

async function composedCluster(
  set: string[] = [],
  serviceClass = "development",
): Promise<string> {
  const template = inlineTemplate(
    await chart(...set),
    "compose-cloudnative-pg",
  );
  const cluster = kind(
    await renderStep(template, 17, undefined, undefined, serviceClass),
    "Cluster",
  );
  assert.ok(cluster, "a Cluster is composed");
  return cluster;
}

const instanceCount = (cluster: string): number => {
  const count = /^ {2}instances: (\d+)$/m.exec(cluster);
  assert.ok(count, "the Cluster declares its instance count");
  return Number(count[1]);
};

const selectedRole = (dump: string): string | undefined =>
  /cnpg\.io\/instanceRole: (\w+)\n/.exec(dump)?.[1];

test("with database-backups off no dump step is declared and no dump service is composed", async () => {
  assert.doesNotMatch(await chart(), /compose-dump-service|-dump\n/);
  assert.doesNotMatch(
    await chart(...databaseRoutes),
    /compose-dump-service|-dump\n/,
  );
});

test("with database-backups on each cluster gets one dump service, named after the cluster, in the claim's namespace", async () => {
  const dumps = services(await composedDumpServices(backups));
  assert.equal(dumps.length, 1, "exactly one dump service per cluster");
  const [dump] = dumps;
  assert.ok(dump, "a dump service is composed");
  assert.match(dump, /^ {2}name: orders-db-dump\n/m);
  assert.match(dump, /^ {2}namespace: orders\n/m);
});

test("with one instance the dump service selects the cluster's primary and reads the database port", async () => {
  const [dump] = services(await composedDumpServices(backups));
  assert.ok(dump, "a dump service is composed");
  assert.match(dump, /cnpg\.io\/cluster: orders-db\n/);
  assert.match(dump, /cnpg\.io\/instanceRole: primary\n/);
  assert.doesNotMatch(dump, /instanceRole: replica/);
  assert.match(dump, /port: 5432\n/);
});

test("with two instances the dump service selects the cluster's replica, not its primary", async () => {
  const [dump] = services(
    await composedDumpServices(
      [...backups, ...serviceClassInstances],
      "standard",
    ),
  );
  assert.ok(dump, "a dump service is composed");
  assert.match(dump, /cnpg\.io\/cluster: orders-db\n/);
  assert.match(dump, /cnpg\.io\/instanceRole: replica\n/);
  assert.doesNotMatch(dump, /instanceRole: primary/);
});

test("with service classes off a standard claim still gets the primary, since it runs one instance", async () => {
  const [dump] = services(await composedDumpServices(backups, "standard"));
  assert.ok(dump, "a dump service is composed");
  assert.match(dump, /cnpg\.io\/instanceRole: primary\n/);
  assert.doesNotMatch(dump, /instanceRole: replica/);
});

test("with database-backups on and database routes on the dump service is composed beside the route", async () => {
  const dumps = services(
    await composedDumpServices([...databaseRoutes, ...backups]),
  );
  assert.equal(dumps.length, 1, "exactly one dump service per cluster");
});

test("the dump service carries no password, secret or age identity", async () => {
  const out = [
    await composedDumpServices(backups),
    await composedDumpServices(
      [...backups, ...serviceClassInstances],
      "standard",
    ),
  ].join("\n---\n");
  assert.doesNotMatch(out, /AGE-SECRET-KEY/);
  assert.doesNotMatch(out, /password|secret/i);
});

test("with database-backups on the dump service matches the golden flag-on render", async () => {
  const dump = await composedDumpServices(backups);
  assert.equal(
    documents(dump)
      .map((doc) => `---\n${doc}`)
      .join(""),
    await fixture("postgresql-dump-service-flag-on.yaml"),
  );
});

test("with database-backups on and two instances the dump service matches the golden replica render", async () => {
  const dump = await composedDumpServices(
    [...backups, ...serviceClassInstances],
    "standard",
  );
  assert.equal(
    documents(dump)
      .map((doc) => `---\n${doc}`)
      .join(""),
    replicaGolden,
  );
});

test("the dump service selects the replica exactly when the Cluster it serves runs two instances", async () => {
  const cases = [
    { set: backups, serviceClass: "development" },
    { set: backups, serviceClass: "standard" },
    {
      set: [...backups, ...serviceClassInstances],
      serviceClass: "development",
    },
    { set: [...backups, ...serviceClassInstances], serviceClass: "standard" },
  ];
  for (const { set, serviceClass } of cases) {
    const count = instanceCount(await composedCluster(set, serviceClass));
    const [dump] = services(await composedDumpServices(set, serviceClass));
    assert.ok(dump, "a dump service is composed");
    assert.equal(
      selectedRole(dump),
      count === 2 ? "replica" : "primary",
      `a ${serviceClass} Cluster with ${count} instances is served by the ${count === 2 ? "replica" : "primary"}`,
    );
  }
});
