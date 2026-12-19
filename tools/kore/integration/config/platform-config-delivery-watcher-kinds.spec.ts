import assert from "node:assert/strict";
import { test } from "vitest";
import {
  admitted,
  appProject,
  renderDelivery,
  withBackedUpDatabase,
  withFlags,
} from "../platform-config-delivery-project-support.js";

const watcherKinds = [
  "rbac.authorization.k8s.io/ClusterRole",
  "rbac.authorization.k8s.io/ClusterRoleBinding",
];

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
  assert.deepEqual(
    kinds.filter((kind) => watcherKinds.includes(kind)),
    [],
  );
}, 120_000);

test("with database-backups and backup-request-hook on, the AppProject has a ClusterRole entry and a ClusterRoleBinding entry", async () => {
  const kinds = await clusterKindsWith(true, true);
  assert.deepEqual(
    kinds.filter((kind) => watcherKinds.includes(kind)).sort(),
    watcherKinds,
  );
}, 120_000);
