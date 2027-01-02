import type { DrillRecord } from "./secrets-first-value-records.js";

const maxRecordAgeMs = 30 * 24 * 60 * 60 * 1000;
const snapshotIdShape = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;
const recordDateShape =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?Z$/;

function parseCalendarDate(date: string): number {
  const text = recordDateShape.exec(date);
  const at = Date.parse(date);
  if (text === null || Number.isNaN(at)) {
    return NaN;
  }
  const parsed = new Date(at);
  const fromText = [
    ...text.slice(1, 7),
    (text[7] ?? "").padEnd(3, "0").slice(0, 3),
  ].map(Number);
  const fromDate = [
    parsed.getUTCFullYear(),
    parsed.getUTCMonth() + 1,
    parsed.getUTCDate(),
    parsed.getUTCHours(),
    parsed.getUTCMinutes(),
    parsed.getUTCSeconds(),
    parsed.getUTCMilliseconds(),
  ];
  return fromDate.every((field, index) => field === fromText[index]) ? at : NaN;
}

function isText(value: string | undefined): boolean {
  return typeof value === "string" && value !== "";
}

function isFresh(date: string, now: Date): boolean {
  const at = parseCalendarDate(date);
  if (Number.isNaN(at)) {
    return false;
  }
  const age = now.getTime() - at;
  return age >= 0 && age <= maxRecordAgeMs;
}

function snapshotNotAfterRecord(snapshotId: string, date: string): boolean {
  const at = parseCalendarDate(
    snapshotId.replace(/T(\d{2})-(\d{2})-(\d{2})Z$/, "T$1:$2:$3Z"),
  );
  const recordedAt = parseCalendarDate(date);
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
