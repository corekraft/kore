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

test("in every environment, closed or open, the gate differs from today's list only by grants, and keeps agent-runtime--nonprod and kore-signin-test", async () => {
  const differences: Record<string, { removed: string[]; added: string[] }> =
    {};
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
    const today = [
      ...new Set([
        "kube-system",
        "kube-public",
        "kube-node-lease",
        ...repository.catalog.components.map(({ namespace }) => namespace),
        ...backups,
      ]),
    ].sort();
    for (const state of ["closed", "open"] as const) {
      const now = admissionGate(repository, state).spec.parameters
        .platformNamespaces;
      expect(now).toEqual(
        expect.arrayContaining(["agent-runtime--nonprod", "kore-signin-test"]),
      );
      differences[`${environment} ${state}`] = {
        removed: today.filter((name) => !now.includes(name)),
        added: now.filter((name) => !today.includes(name)),
      };
    }
  }
  expect(differences).toEqual(
    Object.fromEntries(
      ["local", "vps", "managed-example", "nonprod", "prod"].flatMap(
        (environment) =>
          ["closed", "open"].map((state) => [
            `${environment} ${state}`,
            { removed: ["grants"], added: [] },
          ]),
      ),
    ),
  );
});
