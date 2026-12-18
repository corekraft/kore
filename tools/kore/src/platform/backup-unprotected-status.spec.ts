import { expect, test, vi } from "vitest";
import { loadUnprotectedDatabases, type Repository } from "../config/index.js";
import { repository } from "../testing/index.js";
import {
  backupUnprotectedRowName,
  backupUnprotectedStatus,
} from "./backup-unprotected-status.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  loadUnprotectedDatabases: vi.fn(),
}));

const withFlag = (on: boolean) =>
  repository({ "database-backups": on }) as unknown as Repository;

test("names each declared database that the backup does not protect", async () => {
  vi.mocked(loadUnprotectedDatabases).mockResolvedValue(["reports-db"]);

  const row = await backupUnprotectedStatus(withFlag(true));

  expect(row).toEqual({
    name: backupUnprotectedRowName,
    namespace: "cluster",
    status: "degraded",
    detail:
      "reports-db is declared but not backed up. Set backup: true on each database to protect it",
    unprotected: ["reports-db"],
  });
});

test("uses the plural verb when several databases are unprotected", async () => {
  vi.mocked(loadUnprotectedDatabases).mockResolvedValue(["a-db", "b-db"]);

  const row = await backupUnprotectedStatus(withFlag(true));

  expect(row?.detail).toBe(
    "a-db, b-db are declared but not backed up. Set backup: true on each database to protect it",
  );
});

test("reports ready when every declared database is backed up", async () => {
  vi.mocked(loadUnprotectedDatabases).mockResolvedValue([]);

  const row = await backupUnprotectedStatus(withFlag(true));

  expect(row).toMatchObject({ status: "ready", unprotected: [] });
});

test("returns no row, and reads no records, while database-backups is off", async () => {
  vi.mocked(loadUnprotectedDatabases).mockClear();

  const row = await backupUnprotectedStatus(withFlag(false));

  expect(row).toBeUndefined();
  expect(loadUnprotectedDatabases).not.toHaveBeenCalled();
});

test("returns no row when the loader has no backup target to judge", async () => {
  vi.mocked(loadUnprotectedDatabases).mockResolvedValue(undefined);

  const row = await backupUnprotectedStatus(withFlag(true));

  expect(row).toBeUndefined();
});
