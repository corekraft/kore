import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import type { Repository } from "../config/index.js";
import { cloneDatabase, type CloneOptions } from "./backup-clone.js";
import {
  databaseState,
  dropDatabase,
  loadDump,
  psqlOutput,
} from "./restore-target-server.js";
import { targetPrimary } from "./restore.js";
import { commandLines, fakeRunner } from "./cluster-support.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("./restore-target-server.js", () => ({
  databaseState: vi.fn(),
  dropDatabase: vi.fn(),
  loadDump: vi.fn(),
  psqlOutput: vi.fn(),
}));
vi.mock("./restore.js", () => ({ targetPrimary: vi.fn() }));
vi.mock("./export-cluster.js", () => ({
  execArgs: vi.fn(
    (
      _repository: unknown,
      _namespace: string,
      primary: string,
      _options: unknown,
      command: readonly string[],
    ) => ["exec", primary, "--", ...command],
  ),
}));

const DUMP = "CREATE TABLE orders (id int);\n";

const options: CloneOptions = {
  namespace: "golden-path--vps",
  cluster: "pg-main",
  database: "app",
  ceilingBytes: 1000,
};

function repository(): Repository {
  return {
    root: "/repo",
    environment: { name: "vps", kubeContext: "kore-vps" },
  } as unknown as Repository;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(targetPrimary).mockResolvedValue("pg-main-1");
  vi.mocked(psqlOutput).mockResolvedValue("512");
  vi.mocked(databaseState).mockResolvedValue({ exists: false, tables: 0 });
  vi.mocked(loadDump).mockResolvedValue(undefined);
  vi.mocked(dropDatabase).mockResolvedValue(undefined);
});

test("refuses to clone while database-backups is off, before it reads the primary", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const { runner, run } = fakeRunner(() => DUMP);

  await expect(cloneDatabase(repository(), runner, options)).rejects.toThrow(
    "gated by the flag database-backups",
  );
  expect(targetPrimary).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("refuses a database over the size ceiling before any dump starts", async () => {
  vi.mocked(psqlOutput).mockResolvedValue("2000");
  const { runner, run } = fakeRunner(() => DUMP);

  await expect(cloneDatabase(repository(), runner, options)).rejects.toThrow(
    "over the clone size ceiling of 1000 bytes",
  );
  expect(commandLines(run).some((line) => line.includes("pg_dump"))).toBe(
    false,
  );
  expect(loadDump).not.toHaveBeenCalled();
});

test("refuses a database whose size cannot be read, so the ceiling is never skipped", async () => {
  vi.mocked(psqlOutput).mockResolvedValue("");
  const { runner, run } = fakeRunner(() => DUMP);

  await expect(cloneDatabase(repository(), runner, options)).rejects.toThrow(
    "could not read the size of app",
  );
  expect(commandLines(run).some((line) => line.includes("pg_dump"))).toBe(
    false,
  );
  expect(loadDump).not.toHaveBeenCalled();
});

test("refuses a scratch database name that already exists, before any dump starts", async () => {
  vi.mocked(databaseState).mockResolvedValue({ exists: true, tables: 4 });
  const { runner, run } = fakeRunner(() => DUMP);

  await expect(cloneDatabase(repository(), runner, options)).rejects.toThrow(
    "app_clone already exists in pg-main",
  );
  expect(commandLines(run).some((line) => line.includes("pg_dump"))).toBe(
    false,
  );
  expect(loadDump).not.toHaveBeenCalled();
});

test("refuses a database name that is not a plain identifier, before it reaches the cluster", async () => {
  const { runner } = fakeRunner(() => DUMP);

  await expect(
    cloneDatabase(repository(), runner, {
      ...options,
      database: "app'; DROP DATABASE postgres; --",
    }),
  ).rejects.toThrow("is not a plain database name");
  expect(targetPrimary).not.toHaveBeenCalled();
  expect(loadDump).not.toHaveBeenCalled();
});

test("names the scratch database and the drop command when the drop fails after a good load", async () => {
  vi.mocked(dropDatabase).mockRejectedValue(new Error("psql: connection lost"));
  const { runner } = fakeRunner((command, args) =>
    args.includes("pg_dump") ? DUMP : "",
  );

  await expect(cloneDatabase(repository(), runner, options)).rejects.toThrow(
    'the scratch database "app_clone" was loaded but could not be dropped (psql: connection lost); drop it with',
  );
});

test("says nothing was created when the dump from the primary fails", async () => {
  const { runner } = fakeRunner((command, args) => {
    if (args.includes("pg_dump")) {
      throw new Error("pg_dump: server closed the connection");
    }
    return "";
  });

  await expect(cloneDatabase(repository(), runner, options)).rejects.toThrow(
    "the dump of app from pg-main-1 failed (pg_dump: server closed the connection); nothing was created, so rerun kore data clone",
  );
  expect(loadDump).not.toHaveBeenCalled();
});

test("pipes the primary's dump into the scratch database, runs no age or decrypt, and drops the scratch database", async () => {
  const { runner, run } = fakeRunner((command, args) =>
    args.includes("pg_dump") ? DUMP : "",
  );

  await cloneDatabase(repository(), runner, options);

  expect(loadDump).toHaveBeenCalledWith(
    repository(),
    runner,
    { namespace: "golden-path--vps", primary: "pg-main-1", cluster: "pg-main" },
    "app_clone",
    { create: true, replace: false, plaintext: DUMP },
  );
  const lines = commandLines(run);
  expect(lines.some((line) => line.includes("pg_dump"))).toBe(true);
  expect(lines.some((line) => /\bage\b|--decrypt/.test(line))).toBe(false);
  expect(dropDatabase).toHaveBeenCalledWith(
    repository(),
    runner,
    { namespace: "golden-path--vps", primary: "pg-main-1", cluster: "pg-main" },
    "app_clone",
  );
});

test("a failed load names the removed scratch database and the rerun, and drops nothing a second time", async () => {
  vi.mocked(loadDump).mockRejectedValue(
    new Error(
      'the load into scratch database "app_clone" in pg-main failed: ERROR:  syntax error. The scratch database was removed, so rerun the same command',
    ),
  );
  const { runner } = fakeRunner((command, args) =>
    args.includes("pg_dump") ? DUMP : "",
  );

  await expect(cloneDatabase(repository(), runner, options)).rejects.toThrow(
    'the clone of app into app_clone failed (the load into scratch database "app_clone" in pg-main failed: ERROR:  syntax error. The scratch database was removed, so rerun the same command); rerun kore data clone',
  );
  expect(dropDatabase).not.toHaveBeenCalled();
});
