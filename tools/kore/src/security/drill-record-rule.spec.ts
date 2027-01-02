import { expect, test } from "vitest";
import { judgeDrillRecord } from "./drill-record-rule.js";
import type { DrillRecord } from "./secrets-first-value-records.js";

const NOW = new Date("2026-12-27T12:00:00.000Z");
const TEXT_FIELDS = [
  "environment",
  "drillName",
  "snapshotId",
  "sealKeyId",
] as const;

function validRecord(changes: Partial<DrillRecord> = {}): DrillRecord {
  return {
    fact: "restoreDrillPassed",
    environment: "nonprod",
    drillName: "rebuild-rehearsal",
    date: "2026-12-20T09:30:00Z",
    snapshotId: "2026-12-20T04-05-06Z",
    sealKeyId: "seal-one",
    passed: true,
    ...changes,
  };
}

function withoutField(field: keyof DrillRecord): DrillRecord {
  return { ...validRecord(), [field]: undefined } as unknown as DrillRecord;
}

test("judgeDrillRecord accepts a passing record of a fresh drill", () => {
  expect(judgeDrillRecord(validRecord(), NOW)).toBe(true);
});

test.each(TEXT_FIELDS)(
  "judgeDrillRecord refuses a record with no %s",
  (field) => {
    expect(judgeDrillRecord(withoutField(field), NOW)).toBe(false);
  },
);

test.each(TEXT_FIELDS)(
  "judgeDrillRecord refuses a record with an empty %s",
  (field) => {
    expect(judgeDrillRecord(validRecord({ [field]: "" }), NOW)).toBe(false);
  },
);

test.each([
  "latest",
  "2026-12-20",
  "2026-12-20T04:05:06Z",
  "2026-12-20T04-05-06",
])(
  "judgeDrillRecord refuses the snapshot id %s, which is not of the snapshot form",
  (snapshotId) => {
    expect(judgeDrillRecord(validRecord({ snapshotId }), NOW)).toBe(false);
  },
);

test("judgeDrillRecord refuses a record whose passed is false", () => {
  expect(judgeDrillRecord(validRecord({ passed: false }), NOW)).toBe(false);
});

test("judgeDrillRecord refuses a record with no passed field", () => {
  expect(judgeDrillRecord(withoutField("passed"), NOW)).toBe(false);
});

test("judgeDrillRecord refuses a date later than now", () => {
  const record = validRecord({ date: "2026-12-28T09:30:00Z" });
  expect(judgeDrillRecord(record, NOW)).toBe(false);
});

test("judgeDrillRecord refuses a date more than 30 days before now", () => {
  const record = validRecord({
    date: "2026-11-26T11:59:59.000Z",
    snapshotId: "2026-11-26T04-05-06Z",
  });
  expect(judgeDrillRecord(record, NOW)).toBe(false);
});

test("judgeDrillRecord accepts a date exactly 30 days before now", () => {
  const record = validRecord({
    date: "2026-11-27T12:00:00.000Z",
    snapshotId: "2026-11-27T04-05-06Z",
  });
  expect(judgeDrillRecord(record, NOW)).toBe(true);
});

test("judgeDrillRecord refuses a snapshot id later than the record date", () => {
  const record = validRecord({ snapshotId: "2026-12-20T10-00-00Z" });
  expect(judgeDrillRecord(record, NOW)).toBe(false);
});

test("judgeDrillRecord accepts a snapshot id at the same instant as the record date", () => {
  const record = validRecord({
    date: "2026-12-20T04:05:06Z",
    snapshotId: "2026-12-20T04-05-06Z",
  });
  expect(judgeDrillRecord(record, NOW)).toBe(true);
});

test.each([
  ["2026-02-31T09:30:00Z", "2026-03-04T12:00:00.000Z"],
  ["2026-04-31T09:30:00Z", "2026-05-02T12:00:00.000Z"],
])(
  "judgeDrillRecord refuses the date %s, a day the calendar does not have",
  (date, now) => {
    const record = validRecord({
      date,
      snapshotId: "2026-02-20T04-05-06Z",
    });
    expect(judgeDrillRecord(record, new Date(now))).toBe(false);
  },
);

test("judgeDrillRecord accepts the leap day 2028-02-29", () => {
  const record = validRecord({
    date: "2028-02-29T09:30:00Z",
    snapshotId: "2028-02-29T04-05-06Z",
  });
  expect(judgeDrillRecord(record, new Date("2028-03-01T12:00:00.000Z"))).toBe(
    true,
  );
});

test("judgeDrillRecord refuses a snapshot id that names a day the calendar does not have", () => {
  const record = validRecord({
    date: "2026-03-04T09:30:00Z",
    snapshotId: "2026-02-31T04-05-06Z",
  });
  expect(judgeDrillRecord(record, new Date("2026-03-05T12:00:00.000Z"))).toBe(
    false,
  );
});

test("judgeDrillRecord refuses a date that is not an ISO 8601 UTC time", () => {
  const record = validRecord({
    date: "2026-12-19",
    snapshotId: "2026-12-18T04-05-06Z",
  });
  expect(judgeDrillRecord(record, NOW)).toBe(false);
});
