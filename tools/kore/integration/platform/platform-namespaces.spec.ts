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
import { admissionGate } from "../../src/platform/index.js";

const environments = ["local", "vps", "managed-example", "nonprod", "prod"];

function platformList(repository: Repository): string[] {
  const backups = featureEnabled(repository.environment, databaseBackupsFlag)
    ? [backupJobNamespace, freshnessNamespace]
    : [];
  return [
    ...new Set([
      "kore-system",
      "kube-system",
      "kube-public",
      "kube-node-lease",
      ...repository.catalog.components.map(({ namespace }) => namespace),
      ...backups,
    ]),
  ].sort();
}

test("in every environment grants-service is off, so grants stays a platform namespace and the gate lists the list main lists, closed or open", async () => {
  for (const environment of environments) {
    const repository = await loadRepository(environment);
    expect(
      featureEnabled(repository.environment, "grants-service"),
    ).toBe(false);
    expect(
      repository.catalog.components
        .filter(({ applicationNamespace }) => applicationNamespace === true)
        .map(({ namespace }) => namespace),
    ).toEqual(["grants"]);
    const expected = platformList(repository);
    expect(expected).toContain("grants");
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

test("in every environment, with grants-service on, grants leaves the platform namespaces and every other namespace stays", async () => {
  for (const environment of environments) {
    const loaded = await loadRepository(environment);
    const repository = {
      ...loaded,
      environment: {
        ...loaded.environment,
        features: { ...loaded.environment.features, "grants-service": true },
      },
    };
    const expected = platformList(repository).filter((ns) => ns !== "grants");
    for (const state of ["closed", "open"] as const) {
      expect(
        admissionGate(repository, state).spec.parameters.platformNamespaces,
      ).toEqual(expected);
    }
  }
});
