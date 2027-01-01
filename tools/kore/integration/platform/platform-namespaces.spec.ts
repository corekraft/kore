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

const environments = ["local", "vps", "managed-example", "nonprod", "prod"];

test("in every environment, closed or open, every catalog namespace except grants is a platform namespace", async () => {
  for (const environment of environments) {
    const repository = await loadRepository(environment);
    const backups = featureEnabled(repository.environment, databaseBackupsFlag)
      ? [backupJobNamespace, freshnessNamespace]
      : [];
    const applicationNamespaces = repository.catalog.components
      .filter(({ applicationNamespace }) => applicationNamespace === true)
      .map(({ namespace }) => namespace);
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
    for (const state of ["closed", "open"] as const) {
      const now = admissionGate(repository, state).spec.parameters
        .platformNamespaces;
      expect(now).toEqual(expected);
      expect(now).not.toContain("grants");
      expect(applicationNamespaces).toEqual(["grants"]);
    }
  }
});

test("this change removes exactly grants from the gate list in every environment, closed or open, and adds no name", async () => {
  const differences: Record<string, { removed: string[]; added: string[] }> =
    {};
  for (const environment of environments) {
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
      environments.flatMap((environment) =>
        ["closed", "open"].map((state) => [
          `${environment} ${state}`,
          { removed: ["grants"], added: [] },
        ]),
      ),
    ),
  );
});
