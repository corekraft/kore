import { expect, test } from "vitest";
import {
  backupJobNamespace,
  freshnessNamespace,
} from "../../src/cluster/index.js";
import {
  databaseBackupsFlag,
  featureEnabled,
  loadRepository,
} from "../../src/config/index.js";
import { admissionGate } from "../../src/platform/index.js";

test("in every environment, closed or open, every catalog namespace except grants is a platform namespace, and grants is the only application namespace", async () => {
  for (const environment of [
    "local",
    "vps",
    "managed-example",
    "nonprod",
    "prod",
  ]) {
    const repository = await loadRepository(environment);
    const backups = featureEnabled(repository.environment, databaseBackupsFlag)
      ? [backupJobNamespace, freshnessNamespace]
      : [];
    const expected = [
      ...new Set([
        "kore-system",
        "kube-system",
        "kube-public",
        "kube-node-lease",
        ...repository.catalog.components
          .filter(({ applicationNamespace }) => applicationNamespace !== true)
          .map(({ namespace }) => namespace),
        ...backups,
      ]),
    ].sort();
    expect(
      repository.catalog.components
        .filter(({ applicationNamespace }) => applicationNamespace === true)
        .map(({ namespace }) => namespace),
    ).toEqual(["grants"]);
    for (const state of ["closed", "open"] as const) {
      const now = admissionGate(repository, state).spec.parameters
        .platformNamespaces;
      expect(now).toEqual(expected);
      expect(now).toEqual(
        expect.arrayContaining(["agent-runtime--nonprod", "kore-signin-test"]),
      );
    }
  }
});
