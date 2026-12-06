import assert from "node:assert/strict";
import { test } from "vitest";
import {
  loadRepository,
  platformHelmArgs,
  type Repository,
} from "../../src/config/index.js";

const runTime = { KORE_PLATFORM_DOMAIN: "example.com" };
const backupCharts = ["kore-postgresql-api", "kore-postgresql-rbac"];

async function withFeatures(
  features: Record<string, boolean>,
): Promise<Repository> {
  const base = await loadRepository("local");
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, ...features },
    },
  };
}

function backupValues(args: readonly string[]): string[] {
  return args.filter((arg) => arg.startsWith("databaseBackups="));
}

test("with database-backups on the PostgreSQL API and its RBAC chart are each handed databaseBackups=true", async () => {
  const repository = await withFeatures({ "database-backups": true });
  for (const component of backupCharts) {
    const args = platformHelmArgs(repository.environment, component, runTime);
    const index = args.indexOf("databaseBackups=true");
    assert.notEqual(index, -1, `${component} is handed databaseBackups=true`);
    assert.equal(args[index - 1], "--set", `${component} sets it with --set`);
  }
});

test("with database-backups off no chart is handed a databaseBackups value", async () => {
  const repository = await withFeatures({ "database-backups": false });
  for (const component of backupCharts) {
    const args = platformHelmArgs(repository.environment, component, runTime);
    assert.deepEqual(backupValues(args), [], component);
  }
});

test("with database-backups on no other component is handed a databaseBackups value", async () => {
  const repository = await withFeatures({ "database-backups": true });
  const args = platformHelmArgs(
    repository.environment,
    "kore-platform-config",
    runTime,
  );
  assert.deepEqual(backupValues(args), []);
});
