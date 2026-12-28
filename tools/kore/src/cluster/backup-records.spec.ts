import { expect, expectTypeOf, test } from "vitest";
import {
  NotBuiltError,
  backupJobNamespace,
  dailyBackupCronJob,
  databaseBackupsFlag,
  freshnessConfigMap,
  freshnessNamespace,
  lastSuccessSizeMetric,
  lastSuccessTimestampMetric,
  openbaoSnapshotCronJob,
  openbaoSnapshotRole,
  openbaoSnapshotsFlag,
  restorable,
  weeklyRestoreDrillCronJob,
} from "./backup-records.js";
import type { FreshnessRecord, RestorableVerdict } from "./backup-records.js";

test("the restorable rule answers not restorable, and says why, until #2535 builds it", () => {
  expect(restorable("app")).toEqual({
    restorable: false,
    database: "app",
    reason: expect.stringContaining("#2535"),
  });
  expect(restorable("app")).toEqual({
    restorable: false,
    database: "app",
    reason: expect.stringContaining("database-backups"),
  });
});

test("a restorable verdict is either restorable for a database or not, with a reason only when it is not", () => {
  expectTypeOf<RestorableVerdict>().toEqualTypeOf<
    | { restorable: true; database: string }
    | { restorable: false; database: string; reason: string }
  >();
});

test("the freshness record holds one database's newest manifest pair, its upload pair, its time and its drill status", () => {
  expectTypeOf<FreshnessRecord>().toEqualTypeOf<{
    database: string;
    manifestDigest: string;
    sizeBytes: number;
    time: string;
    uploadDigest?: string;
    uploadSizeBytes?: number;
    drillStatus?: "passed" | "failed" | "missed" | "none";
  }>();
});

test("the flags, job names, ConfigMap and metric names are the names the requests build on", () => {
  expect(databaseBackupsFlag).toBe("database-backups");
  expect(openbaoSnapshotsFlag).toBe("openbao-snapshots");
  expect(backupJobNamespace).toBe("kore-backup");
  expect(dailyBackupCronJob).toBe("kore-backup-daily");
  expect(openbaoSnapshotCronJob).toBe("kore-backup-openbao-snapshot");
  expect(openbaoSnapshotRole).toBe("kore-openbao-snapshot");
  expect(weeklyRestoreDrillCronJob).toBe("kore-backup-weekly-restore-drill");
  expect(freshnessConfigMap).toBe("kore-backup-freshness");
  expect(freshnessNamespace).toBe("kore-backup-freshness");
  expect(lastSuccessTimestampMetric).toBe(
    "kore:backup_last_success_timestamp_seconds",
  );
  expect(lastSuccessSizeMetric).toBe("kore:backup_last_success_size_bytes");
});

test("a not-built refusal names the subject, the flag it waits on and the ticket that builds it", () => {
  const refusal = new NotBuiltError(
    "kore data backup",
    databaseBackupsFlag,
    1649,
  );
  expect(refusal).toBeInstanceOf(Error);
  expect(refusal.message).toBe(
    "kore data backup is not built yet: it is gated by the flag database-backups and built by #1649, so it refuses until then",
  );
});
