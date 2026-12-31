import { expect, test, vi } from "vitest";
import type { DrillRecord } from "../security/index.js";
import { OpenBaoRefusedError } from "./backup-openbao-manifest.js";
import {
  EXPECTED,
  NOW,
  drillAdvice,
  drillRecord,
  refusalMessage,
} from "./restore-openbao-checks.fixture.js";
import {
  DRILL_RECORD_ADVICE,
  checkDrillRecord,
  type OpenBaoRestoreDrillExpectation,
} from "./restore-openbao-checks.js";

const PROD = { ...EXPECTED, environment: "prod" };
function expectRefusal(
  record: DrillRecord | undefined,
  expected: OpenBaoRestoreDrillExpectation,
  ...fields: RegExp[]
): void {
  const run = (): void => checkDrillRecord(record, expected, NOW);
  expect(run).toThrow(OpenBaoRefusedError);
  for (const field of fields) {
    expect(run).toThrow(field);
  }
  expect(refusalMessage(run)).toContain(drillAdvice(expected.snapshotId));
}
function drillRefusalMessage(
  record: DrillRecord | undefined,
  expected: OpenBaoRestoreDrillExpectation = EXPECTED,
): string {
  const message = refusalMessage(() => checkDrillRecord(record, expected, NOW));
  if (message === "") {
    throw new Error("checkDrillRecord did not refuse");
  }
  return message;
}
test("checkDrillRecord refuses a missing drill record", () => {
  expectRefusal(undefined, EXPECTED, /drill record is missing/);
});
test("checkDrillRecord accepts a record of environment nonprod", () => {
  expect(() =>
    checkDrillRecord(drillRecord({ environment: "nonprod" }), EXPECTED, NOW),
  ).not.toThrow();
});
test("checkDrillRecord accepts a record of environment local", () => {
  expect(() =>
    checkDrillRecord(
      drillRecord({ environment: "local" }),
      { ...EXPECTED, environment: "local" },
      NOW,
    ),
  ).not.toThrow();
});
test("checkDrillRecord refuses another environment and names it", () => {
  expectRefusal(drillRecord({ environment: "local" }), EXPECTED, /environment/);
});
test("a drill record of environment prod gives the not-equal message for the expected environment", () => {
  expectRefusal(drillRecord({ environment: "prod" }), EXPECTED, /prod", not/);
});
test("checkDrillRecord refuses an expected environment of prod and no drill record clears it", () => {
  const run = (): void => checkDrillRecord(drillRecord(), PROD, NOW);
  expect(run).toThrow(OpenBaoRefusedError);
  const message = refusalMessage(run);
  expect(message).toContain(
    'the environment SECRETS_API_ENVIRONMENT is "prod", not "nonprod" or "local", so the OpenBao restore does not run in this environment; no drill record clears this refusal',
  );
  expect(message).not.toMatch(/set SECRETS_API_ENVIRONMENT|rerun/);
});
test("checkDrillRecord refuses an undefined record when the expected environment is prod", () => {
  const message = drillRefusalMessage(undefined, PROD);
  expect(message).toContain(
    'the environment SECRETS_API_ENVIRONMENT is "prod", not "nonprod" or "local", so the OpenBao restore does not run in this environment; no drill record clears this refusal',
  );
  expect(message).not.toMatch(/run the restore drill|do not edit/);
});
test("checkDrillRecord refuses the fact snapshotJobRan and names fact", () => {
  expectRefusal(drillRecord({ fact: "snapshotJobRan" }), EXPECTED, /fact/);
});
test("checkDrillRecord refuses the fact offBoxCopiesConfirmed and names fact", () => {
  expectRefusal(
    drillRecord({ fact: "offBoxCopiesConfirmed" }),
    EXPECTED,
    /fact/,
  );
});
test("checkDrillRecord accepts a record of the fact restoreDrillPassed with passed true", () => {
  expect(() =>
    checkDrillRecord(
      drillRecord({ fact: "restoreDrillPassed", passed: true }),
      EXPECTED,
      NOW,
    ),
  ).not.toThrow();
});
test("checkDrillRecord refuses an empty drillName and names it", () => {
  expectRefusal(drillRecord({ drillName: "" }), EXPECTED, /drillName/);
});
test("checkDrillRecord refuses a record whose passed is false and names passed", () => {
  expectRefusal(drillRecord({ passed: false }), EXPECTED, /passed/);
});
test("checkDrillRecord refuses a snapshot id that is not of the snapshot form and names snapshotId", () => {
  expectRefusal(
    drillRecord({ snapshotId: "latest" }),
    EXPECTED,
    /snapshotId/,
    /snapshot id/,
  );
});
test("checkDrillRecord refuses another snapshot id and says to run the drill with this snapshot again", () => {
  const record = drillRecord({ snapshotId: "2026-12-19T04-05-06Z" });
  const refusal = (): void => checkDrillRecord(record, EXPECTED, NOW);
  expect(refusal).toThrow(OpenBaoRefusedError);
  expect(refusal).toThrow(/snapshot id/);
  expect(refusal).toThrow(/run the restore drill with the snapshot/);
  expect(refusal).toThrow(/again/);
  expect(refusal).toThrow(/the drill writes the record/);
  expect(refusal).toThrow(/do not edit a record by hand/);
  expect(refusalMessage(refusal)).not.toMatch(/pick another record/);
});
test("checkDrillRecord refuses a date that is not an ISO 8601 UTC time and names date", () => {
  expectRefusal(
    drillRecord({ date: "2026-12-20" }),
    EXPECTED,
    /date/,
    /ISO 8601/,
  );
});
test("checkDrillRecord refuses a date in the future and names date", () => {
  expectRefusal(
    drillRecord({ date: "2026-12-28T09:30:00Z" }),
    EXPECTED,
    /date/,
    /future/,
  );
});
test("checkDrillRecord refuses a snapshot id after the record date and names snapshotId and date", () => {
  const snapshotId = "2026-12-20T10-00-00Z";
  const record = drillRecord({ snapshotId });
  expectRefusal(record, { ...EXPECTED, snapshotId }, /snapshotId/, /date/);
});
test("checkDrillRecord accepts a snapshot id at the same instant as the record date", () => {
  const snapshotId = "2026-12-20T04-05-06Z";
  const record = drillRecord({ date: "2026-12-20T04:05:06Z", snapshotId });
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, snapshotId }, NOW),
  ).not.toThrow();
});
test("checkDrillRecord refuses an empty seal key id and names sealKeyId", () => {
  expectRefusal(
    drillRecord({ sealKeyId: "" }),
    EXPECTED,
    /sealKeyId/,
    /seal key id/,
  );
});
test("checkDrillRecord refuses another seal key id", () => {
  expectRefusal(
    drillRecord({ sealKeyId: "seal-two" }),
    EXPECTED,
    /seal key id/,
  );
});
test("checkDrillRecord refuses a date older than 30 days", () => {
  const snapshotId = "2026-11-26T04-05-06Z";
  const record = drillRecord({ date: "2026-11-26T11:59:59.000Z", snapshotId });
  expectRefusal(record, { ...EXPECTED, snapshotId }, /date/);
});
test("checkDrillRecord accepts a passing record under 30 days old", () => {
  expect(() => checkDrillRecord(drillRecord(), EXPECTED, NOW)).not.toThrow();
});
test("checkDrillRecord accepts a passing record exactly 30 days old", () => {
  const snapshotId = "2026-11-27T04-05-06Z";
  const record = drillRecord({
    date: "2026-11-27T12:00:00.000Z",
    snapshotId,
  });
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, snapshotId }, NOW),
  ).not.toThrow();
});
test("checkDrillRecord refuses a record with no passed field and names passed", () => {
  const record = drillRecord();
  delete record.passed;
  expectRefusal(record, EXPECTED, /passed/);
});
test("checkDrillRecord refuses a drill record of another environment with the drill advice", () => {
  expectRefusal(drillRecord({ environment: "local" }), EXPECTED, /environment/);
});
test("checkDrillRecord refuses a drill record of another fact with the drill advice", () => {
  expectRefusal(drillRecord({ fact: "snapshotJobRan" }), EXPECTED, /fact/);
});
test("checkDrillRecord refuses an empty drillName with the drill advice", () => {
  expectRefusal(drillRecord({ drillName: "" }), EXPECTED, /drillName/);
});
test("checkDrillRecord refuses a passed flag that is false with the drill advice", () => {
  expectRefusal(drillRecord({ passed: false }), EXPECTED, /passed/);
});
test("checkDrillRecord refuses a snapshot id that is not of the snapshot form with the drill advice", () => {
  expectRefusal(drillRecord({ snapshotId: "latest" }), EXPECTED, /snapshotId/);
});
test("checkDrillRecord refuses another snapshot id with the drill advice", () => {
  expectRefusal(
    drillRecord({ snapshotId: "2026-12-19T04-05-06Z" }),
    EXPECTED,
    /snapshot id/,
  );
});
test("checkDrillRecord refuses a date that is not an ISO 8601 UTC time with the drill advice", () => {
  expectRefusal(drillRecord({ date: "2026-12-20" }), EXPECTED, /date/);
});
test("checkDrillRecord refuses a date in the future with the drill advice", () => {
  expectRefusal(
    drillRecord({ date: "2026-12-28T09:30:00Z" }),
    EXPECTED,
    /future/,
  );
});
test("checkDrillRecord refuses a date older than 30 days with the drill advice", () => {
  const snapshotId = "2026-11-26T04-05-06Z";
  const record = drillRecord({
    date: "2026-11-26T11:59:59.000Z",
    snapshotId,
  });
  expectRefusal(record, { ...EXPECTED, snapshotId }, /older than 30 days/);
});
test("checkDrillRecord refuses a snapshot id after the record date with the drill advice", () => {
  const snapshotId = "2026-12-20T10-00-00Z";
  const record = drillRecord({ snapshotId });
  expectRefusal(record, { ...EXPECTED, snapshotId }, /after its date/);
});
test("checkDrillRecord refuses an empty seal key id with the drill advice", () => {
  expectRefusal(drillRecord({ sealKeyId: "" }), EXPECTED, /sealKeyId/);
});
test("checkDrillRecord refuses another seal key id with the drill advice", () => {
  expectRefusal(
    drillRecord({ sealKeyId: "seal-two" }),
    EXPECTED,
    /seal key id/,
  );
});
test("checkDrillRecord refuses a missing drill record with the drill advice", () => {
  expectRefusal(undefined, EXPECTED, /missing/);
});
test("checkDrillRecord refuses a record the shared rule rejects with the drill advice", async () => {
  vi.resetModules();
  vi.doMock("../security/index.js", async (importOriginal) => {
    const original =
      await importOriginal<typeof import("../security/index.js")>();
    return { ...original, judgeDrillRecord: () => false };
  });
  const module = await import("./restore-openbao-checks.js");
  const manifest = await import("./backup-openbao-manifest.js");
  const refusal = (): void =>
    module.checkDrillRecord(drillRecord(), EXPECTED, NOW);
  expect(refusal).toThrow(manifest.OpenBaoRefusedError);
  expect(refusal).toThrow(/shared drill record rule/);
  expect(refusalMessage(refusal)).toContain(drillAdvice(EXPECTED.snapshotId));
  vi.doUnmock("../security/index.js");
});
test("checkDrillRecord refuses without wording that tells the reader to edit a record", () => {
  const snapshotId = "2026-12-20T10-00-00Z";
  const oldSnapshotId = "2026-11-26T04-05-06Z";
  const messages = [
    drillRefusalMessage(undefined),
    drillRefusalMessage(drillRecord({ environment: "prod" }), PROD),
    drillRefusalMessage(drillRecord(), PROD),
    drillRefusalMessage(drillRecord({ environment: "local" })),
    drillRefusalMessage(drillRecord({ fact: "snapshotJobRan" })),
    drillRefusalMessage(drillRecord({ drillName: "" })),
    drillRefusalMessage(drillRecord({ passed: false })),
    drillRefusalMessage(drillRecord({ snapshotId: "latest" })),
    drillRefusalMessage(drillRecord({ snapshotId: "2026-12-19T04-05-06Z" })),
    drillRefusalMessage(drillRecord({ date: "2026-12-20" })),
    drillRefusalMessage(drillRecord({ date: "2026-12-28T09:30:00Z" })),
    drillRefusalMessage(
      drillRecord({
        date: "2026-11-26T11:59:59.000Z",
        snapshotId: oldSnapshotId,
      }),
      { ...EXPECTED, snapshotId: oldSnapshotId },
    ),
    drillRefusalMessage(drillRecord({ snapshotId }), {
      ...EXPECTED,
      snapshotId,
    }),
    drillRefusalMessage(drillRecord({ sealKeyId: "" })),
    drillRefusalMessage(drillRecord({ sealKeyId: "seal-two" })),
  ];
  for (const message of messages) {
    expect(message).not.toMatch(
      /record a|name the|pick a|record it|record the/,
    );
  }
  expect(DRILL_RECORD_ADVICE).not.toMatch(
    /record a|name the|pick a|record it|record the/,
  );
});
