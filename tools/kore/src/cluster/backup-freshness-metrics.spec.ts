import { expect, test, vi } from "vitest";
import type { ApiRequest } from "./backup-freshness-store.js";
import type { FreshnessRecord } from "./backup-records.js";
import {
  backupMetricsText,
  expectedDatabasesOf,
  readFreshnessRecords,
} from "./backup-freshness-metrics.js";

const freshTime = "2026-12-24T02:00:00Z";
const oldTime = "2026-12-21T02:00:00Z";

function recordOf(database: string, time: string): FreshnessRecord {
  return { database, manifestDigest: "sha256:abc", sizeBytes: 10, time };
}

function recordsOf(
  ...records: FreshnessRecord[]
): ReadonlyMap<string, FreshnessRecord> {
  return new Map(records.map((record) => [record.database, record]));
}

test("serves the expected line of each database and the time of its newest success", () => {
  const text = backupMetricsText(
    ["leads", "notes"],
    recordsOf(recordOf("leads", freshTime), recordOf("notes", freshTime)),
  );

  expect(text).toBe(
    [
      'kore_backup_expected{database="leads"} 1',
      'kore_backup_expected{database="notes"} 1',
      `kore:backup_last_success_timestamp_seconds{database="leads"} ${Date.parse(freshTime) / 1000}`,
      `kore:backup_last_success_timestamp_seconds{database="notes"} ${Date.parse(freshTime) / 1000}`,
      "",
    ].join("\n"),
  );
});

test("serves the time of an old success as it is, so the alarm can measure its age", () => {
  const text = backupMetricsText(
    ["leads"],
    recordsOf(recordOf("leads", oldTime)),
  );

  expect(text).toContain(
    `kore:backup_last_success_timestamp_seconds{database="leads"} ${Date.parse(oldTime) / 1000}`,
  );
});

test("serves the expected line of a database with no record, and no time for it", () => {
  const text = backupMetricsText(
    ["leads", "notes"],
    recordsOf(recordOf("leads", freshTime)),
  );

  expect(text).toContain('kore_backup_expected{database="notes"} 1');
  expect(text).not.toContain(
    'kore:backup_last_success_timestamp_seconds{database="notes"}',
  );
});

test("serves no time for any database when there is no record at all", () => {
  const text = backupMetricsText(["leads", "notes"], recordsOf());

  expect(text).toBe(
    [
      'kore_backup_expected{database="leads"} 1',
      'kore_backup_expected{database="notes"} 1',
      "",
    ].join("\n"),
  );
});

test("serves no time for a record whose time is not a date", () => {
  const text = backupMetricsText(
    ["leads"],
    recordsOf(recordOf("leads", "yesterday")),
  );

  expect(text).toBe('kore_backup_expected{database="leads"} 1\n');
});

test("reads each record of the freshness ConfigMap by its database key", async () => {
  const request: ApiRequest = vi.fn(async () => ({
    status: 200,
    body: JSON.stringify({
      data: {
        leads: JSON.stringify(recordOf("leads", freshTime)),
      },
    }),
  }));

  const records = await readFreshnessRecords(request);

  expect(request).toHaveBeenCalledWith(
    "GET",
    "/api/v1/namespaces/kore-backup-freshness/configmaps/kore-backup-freshness",
  );
  expect(records.get("leads")).toEqual(recordOf("leads", freshTime));
});

test("reads an absent freshness ConfigMap as no record at all", async () => {
  const request: ApiRequest = async () => ({ status: 404, body: "" });

  const records = await readFreshnessRecords(request);

  expect(records.size).toBe(0);
});

test("refuses a read the watcher is not allowed to make, and names the Role that must grant it", async () => {
  const request: ApiRequest = async () => ({
    status: 403,
    body: "forbidden",
  });

  await expect(readFreshnessRecords(request)).rejects.toThrow(
    /HTTP 403.*get on that ConfigMap/,
  );
});

test("refuses a failed read that is not a permission, and names the API error to fix instead of the Role", async () => {
  const request: ApiRequest = async () => ({
    status: 500,
    body: "etcd timeout",
  });

  const failure = readFreshnessRecords(request);

  await expect(failure).rejects.toThrow(/HTTP 500: etcd timeout/);
  await expect(failure).rejects.toThrow(/Fix the API error above/);
  await expect(failure).rejects.not.toThrow(/must grant get/);
});

test("refuses a record that is null, and names the database, the ConfigMap and the fix", async () => {
  const request: ApiRequest = async () => ({
    status: 200,
    body: JSON.stringify({ data: { leads: "null" } }),
  });

  await expect(readFreshnessRecords(request)).rejects.toThrow(
    /the record of leads in the freshness record ConfigMap kore-backup-freshness in kore-backup-freshness is not a backup record.*Run a new backup/,
  );
});

test("refuses a record that is an empty object, and names the database, the ConfigMap and the fix", async () => {
  const request: ApiRequest = async () => ({
    status: 200,
    body: JSON.stringify({ data: { leads: "{}" } }),
  });

  await expect(readFreshnessRecords(request)).rejects.toThrow(
    /the record of leads in the freshness record ConfigMap kore-backup-freshness in kore-backup-freshness is not a backup record.*Run a new backup/,
  );
});

test("refuses a record that is not JSON, and names the database, the ConfigMap and the fix", async () => {
  const request: ApiRequest = async () => ({
    status: 200,
    body: JSON.stringify({ data: { leads: "{not json" } }),
  });

  await expect(readFreshnessRecords(request)).rejects.toThrow(
    /the record of leads in the freshness record ConfigMap kore-backup-freshness in kore-backup-freshness is not JSON.*Run a new backup/,
  );
});

test("reads the database names from KORE_BACKUP_DATABASES as a JSON array", () => {
  expect(
    expectedDatabasesOf({ KORE_BACKUP_DATABASES: '["leads","notes"]' }),
  ).toEqual(["leads", "notes"]);
});

test("refuses to start without KORE_BACKUP_DATABASES, and names the setting and the fix", () => {
  expect(() => expectedDatabasesOf({})).toThrow(
    /KORE_BACKUP_DATABASES is not set.*To fix: apply the platform config that ships it/,
  );
});

test("refuses a KORE_BACKUP_DATABASES that is not a JSON array of names", () => {
  expect(() => expectedDatabasesOf({ KORE_BACKUP_DATABASES: "leads" })).toThrow(
    /KORE_BACKUP_DATABASES must be a JSON array of database names/,
  );
});
