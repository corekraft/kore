import assert from "node:assert/strict";

const word = (...parts: string[]) => parts.join("-");

export const databaseRole = "kore-api";
export const databaseCredentialValue = word(
  "kore-api",
  "database",
  "credential",
  "5b1e",
);

export interface DatabaseCredentialStand {
  create(role: string): { readonly path: string };
  storedAt(path: string): string | undefined;
  workloadValue(role: string): string | undefined;
  repositoryText(): string;
}

export type DatabaseCredentialStandFactory = () => DatabaseCredentialStand;

interface BreakFlags {
  readonly skipsWorkload?: boolean;
  readonly writesRepository?: boolean;
}

function createStand(flags: BreakFlags): DatabaseCredentialStand {
  const secrets = new Map<string, string>();
  const workloads = new Map<string, string>();
  const repositoryFiles: string[] = [];
  return {
    create(role) {
      const path = `secrets/${role}/database`;
      secrets.set(path, databaseCredentialValue);
      repositoryFiles.push(`database: ${path}`);
      if (flags.writesRepository) {
        repositoryFiles.push(`database-password: ${databaseCredentialValue}`);
      }
      if (!flags.skipsWorkload) {
        workloads.set(role, databaseCredentialValue);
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

export const breaksRepositoryStand: DatabaseCredentialStandFactory = () =>
  createStand({ writesRepository: true });

export function assertCredentialReachesWorkload(
  make: DatabaseCredentialStandFactory,
): void {
  const stand = make();
  const { path } = stand.create(databaseRole);
  assert.equal(
    stand.storedAt(path),
    databaseCredentialValue,
    "the database credential of kore-api is not in the secrets store",
  );
  assert.equal(
    stand.workloadValue(databaseRole),
    databaseCredentialValue,
    "the database credential of kore-api does not reach its workload by the secrets path",
  );
}

export function assertCredentialInNoRepositoryFile(
  make: DatabaseCredentialStandFactory,
): void {
  const stand = make();
  stand.create(databaseRole);
  assert.equal(
    stand.repositoryText().includes(databaseCredentialValue),
    false,
    "the database credential of kore-api appears in a file of the repository",
  );
}
