import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { backupAuditRows } from "./backup-audit-rows.js";
import { backupFreshnessStatus } from "./backup-freshness-status.js";
import { backupUnprotectedStatus } from "./backup-unprotected-status.js";

vi.mock("./backup-freshness-status.js");
vi.mock("./backup-unprotected-status.js");

const repository = {} as unknown as Repository;
const runner = {} as Runner;

test("lists both the freshness row and the unprotected row when both are on", async () => {
  const freshness = { name: "backup-freshness" };
  const unprotected = { name: "backup-unprotected" };
  vi.mocked(backupFreshnessStatus).mockResolvedValue(freshness as never);
  vi.mocked(backupUnprotectedStatus).mockResolvedValue(unprotected as never);

  const rows = await backupAuditRows(repository, runner);

  expect(rows).toEqual([freshness, unprotected]);
});

test("lists no rows while database-backups is off", async () => {
  vi.mocked(backupFreshnessStatus).mockResolvedValue(undefined);
  vi.mocked(backupUnprotectedStatus).mockResolvedValue(undefined);

  const rows = await backupAuditRows(repository, runner);

  expect(rows).toEqual([]);
});
