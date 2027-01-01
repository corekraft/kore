import { expect, test } from "vitest";
import { judgeDrillRecord } from "../security/index.js";
import { OpenBaoRefusedError } from "./backup-openbao-manifest.js";
import {
  EXPECTED,
  NOW,
  drillRecord,
} from "./restore-openbao-checks.fixture.js";
import { checkDrillRecord } from "./restore-openbao-checks.js";

test("checkDrillRecord refuses a record with no snapshot id and gives the drill advice", () => {
  const record = drillRecord();
  const missing = { ...record } as Partial<typeof record>;
  delete missing.snapshotId;
  const run = (): void =>
    checkDrillRecord(missing as typeof record, EXPECTED, NOW, judgeDrillRecord);
  expect(run).toThrow(OpenBaoRefusedError);
  expect(run).toThrow(/snapshotId/);
});

test("checkDrillRecord refuses a record with no date before it reaches the shared drill rule", () => {
  const record = drillRecord();
  const missing = { ...record } as Partial<typeof record>;
  delete missing.date;
  const run = (): void =>
    checkDrillRecord(missing as typeof record, EXPECTED, NOW, judgeDrillRecord);
  expect(run).toThrow(OpenBaoRefusedError);
  expect(run).toThrow(/date/);
});
