import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const word = (...parts: string[]) => parts.join("-");

export const databaseRole = "kore-api";
export const otherRole = "billing-api";
export const madeValue = word("kore-api", "database", "credential", "5b1e");
export const otherValue = word("kore-api", "database", "credential", "9c2d");
export const otherRoleValue = word(
  "billing-api",
  "database",
  "credential",
  "7f3a",
);

export interface DatabaseCredentialStand {
  create(role: string, repositoryRoot: string): { readonly path: string };
  storedAt(path: string): string | undefined;
  workloadValue(role: string): string | undefined;
}

export type DatabaseCredentialStandFactory = () => DatabaseCredentialStand;

interface BreakFlags {
  readonly skipsWorkload?: boolean;
  readonly workloadGetsOtherValue?: boolean;
  readonly writesRepository?: boolean;
  readonly writesNestedRepository?: boolean;
  readonly workloadTakesAnyRole?: boolean;
  readonly answersWithoutStore?: boolean;
}

function valueOfRole(role: string): string {
  return role === otherRole ? otherRoleValue : madeValue;
}

function createStand(flags: BreakFlags): DatabaseCredentialStand {
  const secrets = new Map<string, string>();
  const workloads = new Map<string, string>();
  return {
    create(role, repositoryRoot) {
      const path = `secrets/${role}/database`;
      const value = valueOfRole(role);
      secrets.set(path, value);
      if (flags.writesRepository) {
        writeFileSync(
          join(repositoryRoot, "database.env"),
          `database-password=${madeValue}\n`,
        );
      }
      if (flags.writesNestedRepository) {
        mkdirSync(join(repositoryRoot, "nested"));
        writeFileSync(
          join(repositoryRoot, "nested", "database.env"),
          `database-password=${madeValue}\n`,
        );
      }
      if (!flags.skipsWorkload) {
        const reached = flags.workloadGetsOtherValue ? otherValue : value;
        workloads.set(role, reached);
      }
      if (flags.workloadTakesAnyRole) {
        workloads.set(databaseRole, value);
      }
      return { path };
    },
    storedAt(path) {
      if (flags.answersWithoutStore) {
        return madeValue;
      }
      return secrets.get(path);
    },
    workloadValue(role) {
      if (flags.answersWithoutStore) {
        return madeValue;
      }
      return workloads.get(role);
    },
  };
}

export const keepsRuleStand: DatabaseCredentialStandFactory = () =>
  createStand({});

export const breaksWorkloadStand: DatabaseCredentialStandFactory = () =>
  createStand({ skipsWorkload: true });

export const breaksWorkloadValueStand: DatabaseCredentialStandFactory = () =>
  createStand({ workloadGetsOtherValue: true });

export const breaksRepositoryStand: DatabaseCredentialStandFactory = () =>
  createStand({ writesRepository: true });

export const breaksNestedRepositoryStand: DatabaseCredentialStandFactory = () =>
  createStand({ writesNestedRepository: true });

export const breaksSharedRoleStand: DatabaseCredentialStandFactory = () =>
  createStand({ workloadTakesAnyRole: true });

export const breaksWithoutStoreStand: DatabaseCredentialStandFactory = () =>
  createStand({ answersWithoutStore: true });

function withRepositoryRoot(check: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), "kore-api-database-credential-"));
  try {
    check(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function listFiles(root: string): string[] {
  return readdirSync(root, { recursive: true })
    .map((entry) => join(root, String(entry)))
    .filter((file) => statSync(file).isFile());
}

function storedValue(stand: DatabaseCredentialStand, path: string): string {
  const stored = stand.storedAt(path);
  if (stored === undefined || stored.length === 0) {
    assert.fail(
      "the database credential of kore-api is not in the secrets store",
    );
  }
  return stored;
}

export function assertCredentialReachesWorkload(
  make: DatabaseCredentialStandFactory,
): void {
  withRepositoryRoot((root) => {
    const stand = make();
    const { path } = stand.create(databaseRole, root);
    const stored = storedValue(stand, path);
    assert.equal(
      stand.workloadValue(databaseRole) === stored,
      true,
      "the database credential of kore-api does not reach its workload",
    );
  });
}

export function assertOtherRoleDoesNotReachWorkload(
  make: DatabaseCredentialStandFactory,
): void {
  withRepositoryRoot((root) => {
    const stand = make();
    const { path } = stand.create(databaseRole, root);
    const stored = storedValue(stand, path);
    const other = stand.create(otherRole, root);
    assert.equal(
      stand.workloadValue(databaseRole) === stored,
      true,
      "a credential of another role reaches the workload of kore-api",
    );
    assert.equal(
      stand.storedAt(other.path) === stored,
      false,
      "the secrets store gives two roles one value",
    );
  });
}

export function assertCredentialInNoRepositoryFile(
  make: DatabaseCredentialStandFactory,
): void {
  withRepositoryRoot((root) => {
    const stand = make();
    const { path } = stand.create(databaseRole, root);
    const stored = storedValue(stand, path);
    const leaked = listFiles(root).some((file) =>
      readFileSync(file, "utf8").includes(stored),
    );
    assert.equal(
      leaked,
      false,
      "the database credential of kore-api appears in a file of the repository",
    );
  });
}
