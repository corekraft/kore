import { expect, expectTypeOf, test } from "vitest";
import type { DrillEvidence, DrillEvidenceRecord } from "./backup-evidence.js";

test("a drill evidence record names its source, time, database and result", () => {
  expectTypeOf<DrillEvidenceRecord>().toEqualTypeOf<{
    source: "controller" | "weekly-canary";
    time: string;
    database: string;
    result: "passed" | "failed";
  }>();
  const record: DrillEvidenceRecord = {
    source: "weekly-canary",
    time: "2026-12-06T04:00:00.000Z",
    database: "canary",
    result: "passed",
  };
  expect(Object.keys(record).sort()).toEqual([
    "database",
    "result",
    "source",
    "time",
  ]);
});

test("the drill evidence store offers append and read only, so no record is updated or deleted", () => {
  expectTypeOf<keyof DrillEvidence>().toEqualTypeOf<"append" | "read">();
});
