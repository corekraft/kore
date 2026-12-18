import assert from "node:assert/strict";
import { test } from "vitest";
import {
  admitted,
  appProject,
  renderDelivery,
  withBackedUpDatabase,
  watcherKinds,
  withFlags,
} from "../platform-config-delivery-project-support.js";

async function clusterKindsWith(database: boolean, hook: boolean) {
  const base = await withFlags(database);
  const flagged: typeof base = {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, "backup-request-hook": hook },
    },
  };
  const { docs } = await renderDelivery(
    database ? withBackedUpDatabase(flagged) : flagged,
  );
  return admitted(appProject(docs)).clusterKinds;
}

test("with database-backups on and backup-request-hook off, the AppProject has no ClusterRole entry and no ClusterRoleBinding entry", async () => {
  const kinds = await clusterKindsWith(true, false);
  for (const kind of watcherKinds) {
    assert.ok(!kinds.includes(kind), kind);
  }
}, 120_000);

test("with database-backups and backup-request-hook on, the AppProject has a ClusterRole entry and a ClusterRoleBinding entry", async () => {
  const kinds = await clusterKindsWith(true, true);
  for (const kind of watcherKinds) {
    assert.ok(kinds.includes(kind), kind);
  }
}, 120_000);
