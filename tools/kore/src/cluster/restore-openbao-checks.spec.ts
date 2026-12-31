import { expect, test } from "vitest";
import type { DrillRecord } from "../security/index.js";
import { OpenBaoRefusedError } from "./backup-openbao-manifest.js";
import {
  checkDrillRecord,
  checkRestoreLoginGone,
  refuseIfStoreHoldsData,
  type OpenBaoRestoreDrillExpectation,
} from "./restore-openbao-checks.js";

const NOW = new Date("2026-12-27T12:00:00.000Z");

const EXPECTED: OpenBaoRestoreDrillExpectation = {
  environment: "nonprod",
  snapshotId: "2026-12-20T04-05-06Z",
  sealKeyId: "seal-one",
};

function drillRecord(changes: Partial<DrillRecord> = {}): DrillRecord {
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

test("refuseIfStoreHoldsData refuses a store that holds data", () => {
  expect(() => refuseIfStoreHoldsData("kore-secrets", true)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => refuseIfStoreHoldsData("kore-secrets", true)).toThrow(
    /kore-secrets.*restore did not run/,
  );
});

test("refuseIfStoreHoldsData accepts an empty store", () => {
  expect(() => refuseIfStoreHoldsData("kore-secrets", false)).not.toThrow();
});

test("checkDrillRecord refuses a missing drill record", () => {
  expect(() => checkDrillRecord(undefined, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(undefined, EXPECTED, NOW)).toThrow(
    /drill record is missing/,
  );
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
  const record = drillRecord({ environment: "local" });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/environment/);
});

test("checkDrillRecord refuses an environment other than nonprod or local and names it", () => {
  const record = drillRecord({ environment: "prod" });
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, environment: "prod" }, NOW),
  ).toThrow(OpenBaoRefusedError);
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, environment: "prod" }, NOW),
  ).toThrow(/environment/);
});

test("checkDrillRecord refuses the fact snapshotJobRan and names fact", () => {
  const record = drillRecord({ fact: "snapshotJobRan" });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/fact/);
});

test("checkDrillRecord refuses the fact offBoxCopiesConfirmed and names fact", () => {
  const record = drillRecord({ fact: "offBoxCopiesConfirmed" });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/fact/);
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
  const record = drillRecord({ drillName: "" });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/drillName/);
});

test("checkDrillRecord refuses a record whose passed is false and names passed", () => {
  const record = drillRecord({ passed: false });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/passed/);
});

test("checkDrillRecord refuses a snapshot id that is not of the snapshot form and names snapshotId", () => {
  const record = drillRecord({ snapshotId: "latest" });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/snapshotId/);
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/snapshot id/);
});

test("checkDrillRecord refuses another snapshot id and says to run the drill with this snapshot first", () => {
  const record = drillRecord({ snapshotId: "2026-12-19T04-05-06Z" });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  const refusal = (): void => checkDrillRecord(record, EXPECTED, NOW);
  expect(refusal).toThrow(/snapshot id/);
  expect(refusal).toThrow(/run the restore drill with the snapshot/);
  expect(refusal).toThrow(/records the pass/);
  expect(refusal).toThrow(/rerun the restore/);
  let message = "";
  try {
    refusal();
  } catch (error) {
    message = error instanceof Error ? error.message : "";
  }
  expect(message).not.toMatch(/pick another record/);
});

test("checkDrillRecord refuses a date that is not an ISO 8601 UTC time and names date", () => {
  const record = drillRecord({ date: "2026-12-20" });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/date/);
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/ISO 8601/);
});

test("checkDrillRecord refuses a date in the future and names date", () => {
  const record = drillRecord({ date: "2026-12-28T09:30:00Z" });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/date/);
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/future/);
});

test("checkDrillRecord refuses a snapshot id after the record date and names snapshotId and date", () => {
  const snapshotId = "2026-12-20T10-00-00Z";
  const record = drillRecord({ snapshotId });
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, snapshotId }, NOW),
  ).toThrow(OpenBaoRefusedError);
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, snapshotId }, NOW),
  ).toThrow(/snapshotId/);
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, snapshotId }, NOW),
  ).toThrow(/date/);
});

test("checkDrillRecord accepts a snapshot id at the same instant as the record date", () => {
  const snapshotId = "2026-12-20T04-05-06Z";
  const record = drillRecord({ date: "2026-12-20T04:05:06Z", snapshotId });
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, snapshotId }, NOW),
  ).not.toThrow();
});

test("checkDrillRecord refuses an empty seal key id and names sealKeyId", () => {
  const record = drillRecord({ sealKeyId: "" });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/sealKeyId/);
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/seal key id/);
});

test("checkDrillRecord refuses another seal key id", () => {
  const record = drillRecord({ sealKeyId: "seal-two" });
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => checkDrillRecord(record, EXPECTED, NOW)).toThrow(/seal key id/);
});

test("checkDrillRecord refuses a date older than 30 days", () => {
  const snapshotId = "2026-11-26T04-05-06Z";
  const record = drillRecord({
    date: "2026-11-26T11:59:59.000Z",
    snapshotId,
  });
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, snapshotId }, NOW),
  ).toThrow(OpenBaoRefusedError);
  expect(() =>
    checkDrillRecord(record, { ...EXPECTED, snapshotId }, NOW),
  ).toThrow(/date/);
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

test("checkRestoreLoginGone refuses a present mount and names it", () => {
  const presence = { mount: true, role: false, policy: false };
  expect(() => checkRestoreLoginGone(presence)).toThrow(OpenBaoRefusedError);
  expect(() => checkRestoreLoginGone(presence)).toThrow(
    /mount kore-backup-restore/,
  );
});

test("checkRestoreLoginGone refuses a present role and names it", () => {
  const presence = { mount: false, role: true, policy: false };
  expect(() => checkRestoreLoginGone(presence)).toThrow(OpenBaoRefusedError);
  expect(() => checkRestoreLoginGone(presence)).toThrow(
    /role kore-backup-openbao-restore/,
  );
});

test("checkRestoreLoginGone refuses a present policy and names it", () => {
  const presence = { mount: false, role: false, policy: true };
  expect(() => checkRestoreLoginGone(presence)).toThrow(OpenBaoRefusedError);
  expect(() => checkRestoreLoginGone(presence)).toThrow(
    /policy kore-backup-openbao-restore/,
  );
});

test("checkRestoreLoginGone names every present login part", () => {
  const presence = { mount: true, role: true, policy: true };
  const refusal = (): void => checkRestoreLoginGone(presence);
  expect(refusal).toThrow(/mount kore-backup-restore/);
  expect(refusal).toThrow(/role kore-backup-openbao-restore/);
  expect(refusal).toThrow(/policy kore-backup-openbao-restore/);
});

test("checkRestoreLoginGone says what it found after the restore and what to do", () => {
  let message = "";
  try {
    checkRestoreLoginGone({ mount: true, role: false, policy: false });
  } catch (error) {
    message = error instanceof Error ? error.message : "";
  }
  expect(message).toMatch(/found/);
  expect(message).toMatch(/delete/);
  expect(message).not.toMatch(/did not run/);
});

test("checkRestoreLoginGone accepts a gone restore login", () => {
  const presence = { mount: false, role: false, policy: false };
  expect(() => checkRestoreLoginGone(presence)).not.toThrow();
});
