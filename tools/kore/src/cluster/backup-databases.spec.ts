import { afterEach, expect, test, vi } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import { backedUpDatabases } from "./backup-databases.js";
import { commandLines, fakeRepository, fakeRunner } from "./cluster-support.js";

const owned = vi.hoisted(() => ["keycloak-db"]);

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(() => true),
  platformOwnedDatabases: owned,
}));

const readQuery =
  "kubectl --context k3d-kore-local get cluster.postgresql.cnpg.io --all-namespaces --selector platform.kore.dev/retention=Retain -o json";

function retainedClusters(...names: string[]): string {
  return JSON.stringify({
    items: names.map((name) => ({ metadata: { name } })),
  });
}

function withFacts(
  services: Record<string, { hasData: boolean; backedUpDatabases?: string[] }>,
): Repository {
  return Object.assign(fakeRepository(), {
    backupFacts: { targetKind: "interim", services },
  });
}

test("the list is the retained databases the facts back up, plus the platform-owned ones, sorted", async () => {
  const repository = withFacts({
    reference: { hasData: true, backedUpDatabases: ["reference-db"] },
    cache: { hasData: true, backedUpDatabases: [] },
  });
  const { runner } = fakeRunner(() =>
    retainedClusters("reference-db", "keycloak-db"),
  );
  expect(await backedUpDatabases(repository, runner)).toEqual([
    "keycloak-db",
    "reference-db",
  ]);
});

afterEach(() => {
  owned.splice(0, owned.length, "keycloak-db");
});

test("the canary claim is listed with no service fact, since the platform owns it beside Keycloak's", async () => {
  owned.splice(0, owned.length, "keycloak-db", "canary-db");
  const repository = withFacts({
    reference: { hasData: true, backedUpDatabases: ["reference-db"] },
  });
  const { runner } = fakeRunner(() =>
    retainedClusters("canary-db", "keycloak-db", "reference-db"),
  );
  expect(await backedUpDatabases(repository, runner)).toEqual([
    "canary-db",
    "keycloak-db",
    "reference-db",
  ]);
});

test("a retained database that no fact backs up is left out of the list", async () => {
  const repository = withFacts({
    reference: { hasData: true, backedUpDatabases: ["reference-db"] },
  });
  const { runner } = fakeRunner(() =>
    retainedClusters("reference-db", "keycloak-db", "scratch-db"),
  );
  expect(await backedUpDatabases(repository, runner)).not.toContain(
    "scratch-db",
  );
});

test("the cluster is only read, with one query for the retained clusters in every namespace", async () => {
  const repository = withFacts({
    reference: { hasData: true, backedUpDatabases: ["reference-db"] },
  });
  const { runner, run } = fakeRunner(() =>
    retainedClusters("reference-db", "keycloak-db"),
  );
  await backedUpDatabases(repository, runner);
  expect(commandLines(run)).toEqual([readQuery]);
});

test("with database-backups off the list refuses before any cluster is read, and the flag is read by its name", async () => {
  vi.mocked(featureEnabled).mockReturnValueOnce(false);
  const repository = withFacts({
    reference: { hasData: true, backedUpDatabases: ["reference-db"] },
  });
  const { runner, run } = fakeRunner(() => retainedClusters("keycloak-db"));
  await expect(backedUpDatabases(repository, runner)).rejects.toThrow(
    /database-backups is off in local/,
  );
  expect(featureEnabled).toHaveBeenCalledWith(
    expect.objectContaining({ name: "local" }),
    "database-backups",
  );
  expect(run).not.toHaveBeenCalled();
});

test("a platform-owned database the cluster does not retain refuses, naming it", async () => {
  const repository = withFacts({
    reference: { hasData: true, backedUpDatabases: ["reference-db"] },
  });
  const { runner } = fakeRunner(() => retainedClusters("reference-db"));
  await expect(backedUpDatabases(repository, runner)).rejects.toThrow(
    /platform-owned database keycloak-db is not in the retained databases of k3d-kore-local.*On a first install, turn database-backups off in the environment overlay and rerun platform up\./,
  );
});

test("a failed read of the retained clusters refuses and names the context it could not read", async () => {
  const repository = withFacts({
    reference: { hasData: true, backedUpDatabases: ["reference-db"] },
  });
  const runner = {
    run: async () => {
      throw new Error("connection refused");
    },
  };
  await expect(backedUpDatabases(repository, runner)).rejects.toThrow(
    /could not read the retained databases in k3d-kore-local: connection refused.*On a first install, turn database-backups off in the environment overlay and rerun platform up\./,
  );
});

const destroyRemedy =
  "Nothing was removed. Fix what the detail names, then repeat the destroy.";

test("a failed read asks its caller for the remedy it gives, and not the rollout's", async () => {
  const repository = withFacts({
    reference: { hasData: true, backedUpDatabases: ["reference-db"] },
  });
  const runner = {
    run: async () => {
      throw new Error("connection refused");
    },
  };
  const failure = backedUpDatabases(repository, runner, destroyRemedy);
  await expect(failure).rejects.toThrow(
    /could not read the retained databases in k3d-kore-local: connection refused\. Nothing was removed\. Fix what the detail names, then repeat the destroy\./,
  );
  await expect(failure).rejects.not.toThrow(/rolling out|platform up/);
});

test("a platform-owned database the cluster does not retain refuses with the caller's remedy", async () => {
  const repository = withFacts({
    reference: { hasData: true, backedUpDatabases: ["reference-db"] },
  });
  const { runner } = fakeRunner(() => retainedClusters("reference-db"));
  const failure = backedUpDatabases(repository, runner, destroyRemedy);
  await expect(failure).rejects.toThrow(
    /platform-owned database keycloak-db is not in the retained databases of k3d-kore-local.*Nothing was removed\./,
  );
  await expect(failure).rejects.not.toThrow(/platform up/);
});

test("a cluster list that is not JSON refuses rather than reading as no databases", async () => {
  const repository = withFacts({
    reference: { hasData: true, backedUpDatabases: ["reference-db"] },
  });
  const { runner } = fakeRunner(() => "not json");
  await expect(backedUpDatabases(repository, runner)).rejects.toThrow(
    /could not read the retained databases in k3d-kore-local/,
  );
});

test("with no backup facts built, the list refuses before any cluster is read", async () => {
  const { runner, run } = fakeRunner(() => retainedClusters("keycloak-db"));
  await expect(backedUpDatabases(fakeRepository(), runner)).rejects.toThrow(
    /the backup facts are not built/,
  );
  expect(run).not.toHaveBeenCalled();
});

test("a service fact without a backed-up list refuses, naming the service, so an unknown list is never read as no databases", async () => {
  const repository = withFacts({ reference: { hasData: true } });
  const { runner, run } = fakeRunner(() => retainedClusters("keycloak-db"));
  await expect(backedUpDatabases(repository, runner)).rejects.toThrow(
    /service reference has no backedUpDatabases list/,
  );
  expect(run).not.toHaveBeenCalled();
});

test("a list whose backup facts are not built refuses with the declaration to make, and names no flag to turn off", async () => {
  const failure = backedUpDatabases(
    fakeRepository(),
    fakeRunner(() => retainedClusters("keycloak-db")).runner,
  );
  await expect(failure).rejects.toThrow(
    /declare backup\.target in the environment overlay \(ADR 0155\)$/,
  );
  await expect(failure).rejects.not.toThrow(/database-backups off/);
});

test("a list with no platform-owned and no backed-up retained database refuses with the declaration to make, and names no flag to turn off", async () => {
  const saved = owned.splice(0);
  try {
    const repository = withFacts({
      reference: { hasData: true, backedUpDatabases: [] },
    });
    const { runner } = fakeRunner(() => retainedClusters("reference-db"));
    const failure = backedUpDatabases(repository, runner);
    await expect(failure).rejects.toThrow(
      /no database is backed up in local: .*declare backup: true on a database \(ADR 0155\)$/,
    );
    await expect(failure).rejects.not.toThrow(/database-backups off/);
  } finally {
    owned.push(...saved);
  }
});
