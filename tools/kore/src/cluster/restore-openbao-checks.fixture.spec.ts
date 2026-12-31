import { expect, test } from "vitest";
import { judgeDrillRecord } from "../security/index.js";
import {
  EXPECTED,
  NOW,
  drillAdvice,
  drillRecord,
  refusalMessage,
} from "./restore-openbao-checks.fixture.js";

const DEFAULT_RECORD = {
  fact: "restoreDrillPassed",
  environment: "nonprod",
  drillName: "rebuild-rehearsal",
  date: "2026-12-20T09:30:00Z",
  snapshotId: "2026-12-20T04-05-06Z",
  sealKeyId: "seal-one",
  passed: true,
} as const;

test("drillRecord with no changes gives a record that judgeDrillRecord accepts for EXPECTED at NOW", () => {
  expect(judgeDrillRecord(drillRecord(), NOW)).toBe(true);
  expect(drillRecord()).toEqual(DEFAULT_RECORD);
  expect(EXPECTED).toEqual({
    environment: "nonprod",
    snapshotId: "2026-12-20T04-05-06Z",
    sealKeyId: "seal-one",
  });
});

test("drillRecord applies given fields and keeps the other default fields", () => {
  const record = drillRecord({
    drillName: "second-rehearsal",
    passed: false,
    snapshotId: "2026-12-21T05-06-07Z",
  });
  expect(record).toEqual({
    ...DEFAULT_RECORD,
    drillName: "second-rehearsal",
    passed: false,
    snapshotId: "2026-12-21T05-06-07Z",
  });
});

test("drillAdvice contains the snapshot id that it receives", () => {
  const snapshotId = "2026-12-22T06-07-08Z";
  expect(drillAdvice(snapshotId)).toContain(snapshotId);
});

test("refusalMessage returns the message of the error that run throws", () => {
  const run = (): void => {
    throw new Error("the store kore-secrets holds data");
  };
  expect(refusalMessage(run)).toBe("the store kore-secrets holds data");
});

test("refusalMessage fails a refusal check when run throws nothing", () => {
  const message = refusalMessage(() => {});
  expect(message).toBe("");
  expect(() => expect(message).toContain("refused")).toThrow();
});
