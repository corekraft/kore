import { expect, test } from "vitest";
import { judgeDrillRecord, type DrillRecord } from "../security/index.js";
import { OpenBaoRefusedError } from "./backup-openbao-manifest.js";
import {
  EXPECTED,
  NOW,
  drillRecord,
} from "./restore-openbao-checks.fixture.js";
import {
  checkDrillRecord,
  type OpenBaoRestoreDrillExpectation,
} from "./restore-openbao-checks.js";

function expectCalendarRefusal(
  record: DrillRecord,
  expected: OpenBaoRestoreDrillExpectation,
  field: RegExp,
): void {
  const run = (): void =>
    checkDrillRecord(record, expected, NOW, judgeDrillRecord);
  expect(run).toThrow(OpenBaoRefusedError);
  expect(run).toThrow(/calendar/);
  expect(run).toThrow(field);
}

test.each(["2026-02-31T09:30:00Z", "2026-04-31T09:30:00Z"])(
  "checkDrillRecord refuses the date %s, a day the calendar does not have",
  (date) => {
    expectCalendarRefusal(drillRecord({ date }), EXPECTED, /date/);
  },
);

test("checkDrillRecord refuses a snapshot id that names a day the calendar does not have and names snapshotId", () => {
  const snapshotId = "2026-02-31T04-05-06Z";
  expectCalendarRefusal(
    drillRecord({ snapshotId }),
    { ...EXPECTED, snapshotId },
    /snapshotId/,
  );
});

test("checkDrillRecord accepts the leap day 2028-02-29", () => {
  const snapshotId = "2028-02-29T04-05-06Z";
  const record = drillRecord({ date: "2028-02-29T09:30:00Z", snapshotId });
  const at = new Date("2028-03-01T12:00:00.000Z");
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, snapshotId }, at, judgeDrillRecord),
  ).not.toThrow();
});
