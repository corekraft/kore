import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { environmentStatePath } from "../runtime/index.js";
import {
  readAppImageLock,
  removeAppImageLock,
  writeAppImageService,
} from "./app-image-lock.js";

vi.mock("node:fs/promises");
vi.mock("node:path");
vi.mock("../runtime/index.js", () => ({ environmentStatePath: vi.fn() }));

const source = "/repo/.kore/state/environments/local/app-images.lock.json";
const command =
  "kore images lock --environment local --service undercurrent --commit <40 hex> [--frontend sha256:<hex>] --bff sha256:<hex> --source <folder>";
const commit = "a".repeat(40);
const digestA = `sha256:${"a".repeat(64)}`;
const digestB = `sha256:${"b".repeat(64)}`;
const frontendRepository =
  "registry.kore.internal/corekraft/undercurrent/frontend";
const bffRepository = "registry.kore.internal/corekraft/undercurrent/bff";

function component(repository: string, digest: string) {
  return { repository, digest };
}

function undercurrent(overrides: Record<string, unknown> = {}) {
  return {
    commit,
    components: {
      frontend: component(frontendRepository, digestA),
      bff: component(bffRepository, digestB),
    },
    ...overrides,
  };
}

function lockOf(
  services: Record<string, unknown>,
  version: unknown = 1,
): string {
  return JSON.stringify({ version, services }, null, 2);
}

function missingFile(): Error {
  return Object.assign(new Error("no such file"), { code: "ENOENT" });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(environmentStatePath).mockReturnValue(source);
  vi.mocked(dirname).mockReturnValue("/repo/.kore/state/environments/local");
});

test("reading a lock whose digest is a tag fails, and the error names the file and the command that writes it again", async () => {
  vi.mocked(readFile).mockResolvedValue(
    lockOf({
      undercurrent: undercurrent({
        components: {
          frontend: component(frontendRepository, "v1.2.3"),
          bff: component(bffRepository, digestB),
        },
      }),
    }),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} has a digest for undercurrent frontend that is not sha256 (a tag is refused); delete it, then run ${command} for each service`,
  );
});

test("the lock is the app-images.lock.json of the environment's state folder, so it stays under .kore/", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await readAppImageLock("/repo", "local");

  expect(environmentStatePath).toHaveBeenCalledWith(
    "/repo",
    "local",
    "app-images.lock.json",
  );
  expect(readFile).toHaveBeenCalledWith(source, "utf8");
});

test("reading a missing lock returns no lock and no error", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await expect(readAppImageLock("/repo", "local")).resolves.toBeUndefined();
});

test("reading a lock fails for any cause other than a missing file, and the cause is rethrown", async () => {
  vi.mocked(readFile).mockRejectedValue(
    Object.assign(new Error("permission denied"), { code: "EACCES" }),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    "permission denied",
  );
});

test("a lock that is JSON null, or not JSON at all, is refused as a file to delete, not with a crash", async () => {
  vi.mocked(readFile).mockResolvedValue("null");
  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} is not a JSON object; delete it, then run kore images lock --environment local --service <name> --commit <40 hex> [--frontend sha256:<hex>] --bff sha256:<hex> --source <folder> for each service`,
  );

  vi.mocked(readFile).mockResolvedValue("{");
  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} is not valid JSON; delete it, then run kore images lock --environment local --service <name> --commit <40 hex> [--frontend sha256:<hex>] --bff sha256:<hex> --source <folder> for each service`,
  );
});

test("a service name that does not match [a-z0-9-]+ is refused with the placeholder command, never with the bad name in the command", async () => {
  vi.mocked(readFile).mockResolvedValue(
    lockOf({ Under_current: undercurrent() }),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} has an invalid service name Under_current, and a service name must match [a-z0-9-]+; delete it, then run kore images lock --environment local --service <name> --commit <40 hex> [--frontend sha256:<hex>] --bff sha256:<hex> --source <folder> for each service`,
  );
  await expect(
    writeAppImageService("/repo", "local", "Under_current", undercurrent()),
  ).rejects.toThrow(
    `has an invalid service name Under_current, and a service name must match [a-z0-9-]+; rewrite it with kore images lock --environment local --service <name> --commit <40 hex> [--frontend sha256:<hex>] --bff sha256:<hex> --source <folder>`,
  );
});

test("the check refuses a short commit and a tag in place of the commit, each error naming the file and the command", async () => {
  for (const bad of ["abc1234", "v1.2.3", "A".repeat(40)]) {
    vi.mocked(readFile).mockResolvedValue(
      lockOf({ undercurrent: undercurrent({ commit: bad }) }),
    );

    await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
      `app image lock ${source} has a commit for undercurrent that is not 40 lowercase hex characters (a tag or a short commit is refused); delete it, then run ${command} for each service`,
    );
  }
});

test("the check refuses a lock with a missing component, naming the component and the service", async () => {
  vi.mocked(readFile).mockResolvedValue(
    lockOf({
      undercurrent: undercurrent({
        components: { frontend: component(frontendRepository, digestA) },
      }),
    }),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} has no bff component for undercurrent; delete it, then run ${command} for each service`,
  );
});

test("the check refuses a version it does not know, naming the version and the command", async () => {
  vi.mocked(readFile).mockResolvedValue(
    lockOf({ undercurrent: undercurrent() }, 2),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} has version 2, and only version 1 is known; delete it, then run kore images lock --environment local --service <name> --commit <40 hex> [--frontend sha256:<hex>] --bff sha256:<hex> --source <folder> for each service`,
  );
});

test("the check refuses a tag in a component repository, naming the file and the command", async () => {
  vi.mocked(readFile).mockResolvedValue(
    lockOf({
      undercurrent: undercurrent({
        components: {
          frontend: component(`${frontendRepository}:latest`, digestA),
          bff: component(bffRepository, digestB),
        },
      }),
    }),
  );

  await expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} has a tag in the repository of undercurrent frontend; delete it, then run ${command} for each service`,
  );
});

test("a write of one service keeps the entries of the other services as they were", async () => {
  const other = undercurrent({ commit: "c".repeat(40) });
  vi.mocked(readFile).mockResolvedValue(lockOf({ other }));

  await writeAppImageService("/repo", "local", "undercurrent", undercurrent());

  expect(writeFile).toHaveBeenCalledTimes(1);
  const [path, text] = vi.mocked(writeFile).mock.calls[0]!;
  expect(path).toBe(source);
  expect(JSON.parse(text as string)).toEqual({
    version: 1,
    services: { other, undercurrent: undercurrent() },
  });
});

test("a write with no lock yet creates the file with that one service, readable by the owner only", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await writeAppImageService("/repo", "local", "undercurrent", undercurrent());

  expect(mkdir).toHaveBeenCalledWith("/repo/.kore/state/environments/local", {
    recursive: true,
  });
  const [path, text, options] = vi.mocked(writeFile).mock.calls[0]!;
  expect(path).toBe(source);
  expect(JSON.parse(text as string)).toEqual({
    version: 1,
    services: { undercurrent: undercurrent() },
  });
  expect(options).toEqual({ mode: 0o600 });
});

test("a write of a bad entry refuses before it touches the file, so the file is not changed", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await expect(
    writeAppImageService(
      "/repo",
      "local",
      "undercurrent",
      undercurrent({ commit: "v1.2.3" }),
    ),
  ).rejects.toThrow(`rewrite it with ${command}`);

  expect(mkdir).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});

const migrationA = { path: "migrations/0001_a.sql", sha256: "c".repeat(64) };
const migrationB = { path: "migrations/0002_b.sql", sha256: "d".repeat(64) };
const expandOnly = {
  migrations: "expand-only",
  migrationFiles: [migrationA, migrationB],
};

function migratedLock(overrides: Record<string, unknown>): string {
  return lockOf({ undercurrent: undercurrent(overrides) });
}

function refusesMigration(overrides: Record<string, unknown>, problem: string) {
  vi.mocked(readFile).mockResolvedValue(migratedLock(overrides));

  return expect(readAppImageLock("/repo", "local")).rejects.toThrow(
    `app image lock ${source} ${problem}; rewrite it with ${command}`,
  );
}

test("an entry with no migration fields is written with the same bytes as before", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await writeAppImageService("/repo", "local", "undercurrent", undercurrent());

  const [, text] = vi.mocked(writeFile).mock.calls[0]!;
  expect(text).toBe(`${lockOf({ undercurrent: undercurrent() })}\n`);
});

test("reading an expand-only entry whose migration files are in path order returns the entry", async () => {
  vi.mocked(readFile).mockResolvedValue(migratedLock(expandOnly));

  await expect(readAppImageLock("/repo", "local")).resolves.toEqual({
    version: 1,
    services: { undercurrent: undercurrent(expandOnly) },
  });
});

test("reading a migrations value other than expand-only is refused, and the error names the service and the field", async () => {
  for (const bad of ["contract", "expand"]) {
    await refusesMigration(
      { ...expandOnly, migrations: bad },
      `has a migrations value for undercurrent that is not "expand-only"`,
    );
  }
});

test("reading migrations without migrationFiles, or migrationFiles without migrations, is refused and names the missing field", async () => {
  await refusesMigration(
    { migrations: "expand-only" },
    "has a migrations field for undercurrent with no migrationFiles field",
  );
  await refusesMigration(
    { migrationFiles: [migrationA] },
    "has a migrationFiles field for undercurrent with no migrations field",
  );
});

test("reading an empty or non-list migrationFiles field is refused, and the error names the field", async () => {
  for (const bad of [[], "migrations/0001_add_column.sql", { path: "x" }]) {
    await refusesMigration(
      { ...expandOnly, migrationFiles: bad },
      "has a migrationFiles field for undercurrent that is not a non-empty list",
    );
  }
});

test("reading a migration sha256 that is not 64 lowercase hex characters is refused, and the error names the service", async () => {
  for (const bad of [
    `sha256:${"c".repeat(64)}`,
    "C".repeat(64),
    "c".repeat(63),
  ]) {
    await refusesMigration(
      { ...expandOnly, migrationFiles: [{ ...migrationA, sha256: bad }] },
      "has a migrationFiles sha256 for undercurrent that is not 64 lowercase hex characters",
    );
  }
});

test("reading a migration path that does not start with migrations/ is refused, and the error names the service", async () => {
  for (const bad of ["migrations-0001.sql", "other/0001.sql"]) {
    await refusesMigration(
      { ...expandOnly, migrationFiles: [{ ...migrationA, path: bad }] },
      "has a migrationFiles path for undercurrent that does not start with migrations/",
    );
  }
});

test("reading migrationFiles that repeat a path is refused, and the error names the service", async () => {
  await refusesMigration(
    { ...expandOnly, migrationFiles: [migrationA, migrationA] },
    "has migrationFiles for undercurrent that repeat a path",
  );
});

test("reading migrationFiles out of path order is refused, and the error names the service", async () => {
  await refusesMigration(
    { ...expandOnly, migrationFiles: [migrationB, migrationA] },
    "has migrationFiles for undercurrent that are not in ascending path order",
  );
});

test("a write of an entry with a migration field alone is refused before it touches the file", async () => {
  vi.mocked(readFile).mockRejectedValue(missingFile());

  await expect(
    writeAppImageService(
      "/repo",
      "local",
      "undercurrent",
      undercurrent({ migrations: "expand-only" }),
    ),
  ).rejects.toThrow(
    `app image lock ${source} has a migrations field for undercurrent with no migrationFiles field; rewrite it with ${command}`,
  );

  expect(mkdir).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});

test("removing the lock removes only the app image lock file, and a missing file is no error", async () => {
  await removeAppImageLock("/repo", "local");

  expect(rm).toHaveBeenCalledWith(source, { force: true });
  expect(rm).toHaveBeenCalledTimes(1);
});
