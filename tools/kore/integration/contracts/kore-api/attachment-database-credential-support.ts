import assert from "node:assert/strict";

const word = (...parts: string[]) => parts.join("-");

export const databaseRole = "kore-api";
const madeValue = word("kore-api", "database", "credential", "5b1e");
const otherValue = word("kore-api", "database", "credential", "9c2d");

export interface DatabaseCredentialStand {
  create(role: string): { readonly path: string };
  storedAt(path: string): string | undefined;
  workloadValue(role: string): string | undefined;
  repositoryText(): string;
}

export type DatabaseCredentialStandFactory = () => DatabaseCredentialStand;

interface BreakFlags {
  readonly skipsWorkload?: boolean;
  readonly workloadGetsOtherValue?: boolean;
  readonly writesRepository?: boolean;
}

function createStand(flags: BreakFlags): DatabaseCredentialStand {
  const secrets = new Map<string, string>();
  const workloads = new Map<string, string>();
  const repositoryFiles: string[] = [];
  return {
    create(role) {
      const path = `secrets/${role}/database`;
      secrets.set(path, madeValue);
      repositoryFiles.push(`database: ${path}`);
      if (flags.writesRepository) {
        repositoryFiles.push(`database-password: ${madeValue}`);
      }
      if (!flags.skipsWorkload) {
        workloads.set(
          role,
          flags.workloadGetsOtherValue ? otherValue : madeValue,
        );
      }
      return { path };
    },
    storedAt(path) {
      return secrets.get(path);
    },
    workloadValue(role) {
      return workloads.get(role);
    },
    repositoryText() {
      return repositoryFiles.join("\n");
    },
  };
}

export const databaseCredentialStand: DatabaseCredentialStandFactory = () =>
  createStand({});

export const breaksWorkloadStand: DatabaseCredentialStandFactory = () =>
  createStand({ skipsWorkload: true });

export const breaksWorkloadValueStand: DatabaseCredentialStandFactory = () =>
  createStand({ workloadGetsOtherValue: true });

export const breaksRepositoryStand: DatabaseCredentialStandFactory = () =>
  createStand({ writesRepository: true });

export function assertCredentialReachesWorkload(
  make: DatabaseCredentialStandFactory,
): void {
  const stand = make();
  const { path } = stand.create(databaseRole);
  const stored = stand.storedAt(path);
  if (stored === undefined || stored.length === 0) {
    assert.fail(
      "the database credential of kore-api is not in the secrets store",
    );
  }
  assert.equal(
    stand.workloadValue(databaseRole),
    stored,
    "the database credential of kore-api does not reach its workload by the secrets path",
  );
}

export function assertCredentialInNoRepositoryFile(
  make: DatabaseCredentialStandFactory,
): void {
  const stand = make();
  const { path } = stand.create(databaseRole);
  const stored = stand.storedAt(path);
  if (stored === undefined || stored.length === 0) {
    assert.fail(
      "the database credential of kore-api is not in the secrets store",
    );
  }
  assert.equal(
    stand.repositoryText().includes(stored),
    false,
    "the database credential of kore-api appears in a file of the repository",
  );
}
