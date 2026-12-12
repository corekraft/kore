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
