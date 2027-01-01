import type { DrillRecord } from "../security/index.js";
import {
  DRILL_RECORD_ADVICE,
  type OpenBaoRestoreDrillExpectation,
} from "./restore-openbao-checks.js";

export const NOW = new Date("2026-12-27T12:00:00.000Z");

export const EXPECTED: OpenBaoRestoreDrillExpectation = {
  environment: "nonprod",
  snapshotId: "2026-12-20T04-05-06Z",
  sealKeyId: "seal-one",
};

export function drillRecord(changes: Partial<DrillRecord> = {}): DrillRecord {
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

export function drillAdvice(snapshotId: string): string {
  return `${DRILL_RECORD_ADVICE}; the snapshot id is ${snapshotId}`;
}

export function refusalMessage(run: () => void): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : "";
  }
  return "";
}
