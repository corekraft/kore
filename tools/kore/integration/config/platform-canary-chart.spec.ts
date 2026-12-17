import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  enabledComponents,
  findRoot,
  loadRepository,
  orderedComponents,
  platformHelmArgs,
  validateRepository,
} from "../../src/config/index.js";

const run = promisify(execFile);

const canaryClaim = {
  name: "canary-db",
  namespace: "backup-canary",
  component: "kore-platform-canary",
};

async function render(): Promise<string> {
  const root = await findRoot();
  const repository = await loadRepository("local");
  const { stdout } = await run("helm", [
    "template",
    canaryClaim.component,
    join(root, "infra/charts/platform-canary"),
    "--namespace",
    canaryClaim.namespace,
    ...platformHelmArgs(repository.environment, canaryClaim.component),
  ]);
  return stdout;
}

test("the canary is a database-backups component in backup-canary, installed after the PostgreSQL API, and not enabled while the flag is off", async () => {
  for (const name of ["local", "managed-example"]) {
    const repository = await loadRepository(name);
    await validateRepository(repository);
    const canary = repository.catalog.components.find(
      (c) => c.name === canaryClaim.component,
    );
    assert.equal(canary?.featureFlag, "database-backups");
    assert.equal(canary?.kind, "local-chart");
    assert.equal(canary?.namespace, canaryClaim.namespace);
    assert.deepEqual(canary?.ownsCRDs, []);
    assert.ok(canary?.dependencies.includes("kore-postgresql-api"));
    assert.deepEqual(canary?.readiness, [
      `postgresqlinstance.platform.kore.dev/${canaryClaim.name}`,
    ]);
    const installed = enabledComponents(repository).map((c) => c.name);
    assert.equal(installed.includes(canaryClaim.component), false);
    const order = orderedComponents(repository.catalog).map((c) => c.name);
    assert.ok(
      order.indexOf("kore-postgresql-api") <
        order.indexOf(canaryClaim.component),
    );
  }
});

test("the chart renders with the database-backups feature flag that kore passes to every local chart, so helm accepts the features key", async () => {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    canaryClaim.component,
    join(root, "infra/charts/platform-canary"),
    "--namespace",
    canaryClaim.namespace,
    "--set",
    "features.database-backups=false",
  ]);
  assert.match(stdout, /kind: PostgreSQLInstance/);
});

test("the canary claims canary-db through the platform PostgreSQL API in backup-canary with Retain, so a down keeps its rows", async () => {
  const rendered = await render();
  const claim = rendered
    .split(/^---$/m)
    .find((part) => part.includes("kind: PostgreSQLInstance"));
  assert.ok(claim, "the chart renders one PostgreSQLInstance");
  assert.match(claim, /apiVersion: platform\.kore\.dev\/v1alpha1/);
  assert.match(claim, new RegExp(`name: ${canaryClaim.name}\\n`));
  assert.match(claim, new RegExp(`namespace: ${canaryClaim.namespace}\\n`));
  assert.match(claim, /retentionPolicy: Retain/);
  assert.match(claim, /connectionSecretName: canary-db-connection/);
});
