import type { DrillRecord } from "./secrets-first-value-records.js";

const maxRecordAgeMs = 30 * 24 * 60 * 60 * 1000;
const snapshotIdShape = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;

function isText(value: string | undefined): boolean {
  return typeof value === "string" && value !== "";
}

function isFresh(date: string, now: Date): boolean {
  const at = Date.parse(date);
  if (Number.isNaN(at)) {
    return false;
  }
  const age = now.getTime() - at;
  return age >= 0 && age <= maxRecordAgeMs;
}

function snapshotNotAfterRecord(snapshotId: string, date: string): boolean {
  const at = Date.parse(
    snapshotId.replace(/T(\d{2})-(\d{2})-(\d{2})Z$/, "T$1:$2:$3Z"),
  );
  const recordedAt = Date.parse(date);
  return !Number.isNaN(at) && !Number.isNaN(recordedAt) && at <= recordedAt;
}

function didPass(record: DrillRecord): boolean {
  return record.passed === true;
}

export function judgeDrillRecord(record: DrillRecord, now: Date): boolean {
  return (
    isText(record.environment) &&
    isText(record.drillName) &&
    isText(record.snapshotId) &&
    isText(record.sealKeyId) &&
    snapshotIdShape.test(record.snapshotId) &&
    didPass(record) &&
    isFresh(record.date, now) &&
    snapshotNotAfterRecord(record.snapshotId, record.date)
  );
}
