import { expect, test } from "vitest";
import {
  backupJobNamespace,
  freshnessNamespace,
} from "../../src/cluster/index.js";
import {
  databaseBackupsFlag,
  featureEnabled,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { admissionGate, platformNamespaces } from "../../src/platform/index.js";

const environments = ["local", "vps", "managed-example", "nonprod", "prod"];
const todaySystemNamespaces = ["kube-system", "kube-public", "kube-node-lease"];

function todayPlatformNamespaces(repository: Repository): string[] {
  const backups = featureEnabled(repository.environment, databaseBackupsFlag)
    ? [backupJobNamespace, freshnessNamespace]
    : [];
  return [
    ...new Set([
      ...todaySystemNamespaces,
      ...repository.catalog.components.map(({ namespace }) => namespace),
      ...backups,
    ]),
  ].sort();
}

test("in every environment the admission gate differs from today's list only by grants, which it no longer names", async () => {
  const differences: Record<string, { removed: string[]; added: string[] }> =
    {};
  for (const environment of environments) {
    const repository = await loadRepository(environment);
    const today = todayPlatformNamespaces(repository);
    const now = admissionGate(repository, "closed").spec.parameters
      .platformNamespaces;
    differences[environment] = {
      removed: today.filter((name) => !now.includes(name)),
      added: now.filter((name) => !today.includes(name)),
    };
  }
  expect(differences).toEqual(
    Object.fromEntries(
      environments.map((environment) => [
        environment,
        { removed: ["grants"], added: [] },
      ]),
    ),
  );
});

test.each(environments)(
  "in %s the admission gate lists no grants namespace, closed or open, and keeps agent-runtime--nonprod and kore-signin-test",
  async (environment) => {
    const repository = await loadRepository(environment);
    for (const state of ["closed", "open"] as const) {
      const listed = admissionGate(repository, state).spec.parameters
        .platformNamespaces;
      expect(listed).not.toContain("grants");
      expect(listed).toContain("agent-runtime--nonprod");
      expect(listed).toContain("kore-signin-test");
    }
  },
);

test("in every environment the platform namespaces are the ones the gate lists", async () => {
  for (const environment of environments) {
    const repository = await loadRepository(environment);
    expect(platformNamespaces(repository)).toEqual(
      admissionGate(repository, "closed").spec.parameters.platformNamespaces,
    );
  }
});
