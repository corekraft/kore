import { judgeDrillRecord, type DrillRecord } from "../security/index.js";
import { OpenBaoRefusedError } from "./backup-openbao-manifest.js";

const DRILL_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const SNAPSHOT_ID_SHAPE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;
const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

export const DRILL_TICKET =
  "[Live drill: restore an OpenBao snapshot into a throwaway OpenBao and read a made-up value back](https://github.com/corekraft/kore/issues/9463)";

export const DRILL_RECORD_ADVICE = `the recorder that writes the drill record is not built yet; ${DRILL_TICKET} builds it; do not edit a record by hand`;

function drillRecordAdvice(snapshotId: string): string {
  return `${DRILL_RECORD_ADVICE}; the snapshot id is ${snapshotId}`;
}

export const RESTORE_LOGIN_NAMES = {
  mount: "kore-backup-restore",
  role: "kore-backup-openbao-restore",
  policy: "kore-backup-openbao-restore",
} as const;

export {
  kubectlRestoreObjectReader,
  refuseIfRestoreObjectsAbsent,
  RESTORE_OBJECT_NAMES,
} from "./restore-openbao-objects.js";
export type { RestoreObjectReader } from "./restore-openbao-objects.js";

export interface OpenBaoRestoreDrillExpectation {
  environment: string;
  snapshotId: string;
  sealKeyId: string;
}

export interface RestoreLoginPresence {
  mount: boolean;
  role: boolean;
  policy: boolean;
}

function isAllowedEnvironment(environment: string): boolean {
  return environment === "nonprod" || environment === "local";
}

function isText(value: string | undefined): boolean {
  return typeof value === "string" && value !== "";
}

function parseSnapshotId(snapshotId: string): number {
  if (typeof snapshotId !== "string" || !SNAPSHOT_ID_SHAPE.test(snapshotId)) {
    return NaN;
  }
  return Date.parse(
    snapshotId.replace(/T(\d{2})-(\d{2})-(\d{2})Z$/, "T$1:$2:$3Z"),
  );
}

function parseDate(date: string): number {
  if (typeof date !== "string" || !DATE_SHAPE.test(date)) {
    return NaN;
  }
  return Date.parse(date);
}

export function refuseIfStoreHoldsData(
  storeName: string,
  holdsData: boolean,
): void {
  if (holdsData) {
    throw new OpenBaoRefusedError(
      `the store ${storeName} already holds data, so the OpenBao restore did not run; restore into a fresh instance whose store is empty`,
    );
  }
}

function checkExpectedEnvironment(
  expected: OpenBaoRestoreDrillExpectation,
): void {
  if (!isAllowedEnvironment(expected.environment)) {
    throw new OpenBaoRefusedError(
      `the environment SECRETS_API_ENVIRONMENT is "${expected.environment}", not "nonprod" or "local", so the OpenBao restore does not run in this environment; no drill record clears this refusal`,
    );
  }
}

function checkDrillIdentity(
  record: DrillRecord,
  expected: OpenBaoRestoreDrillExpectation,
): void {
  if (record.environment !== expected.environment) {
    throw new OpenBaoRefusedError(
      `the drill record environment is "${record.environment}", not "${expected.environment}", so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
  if (record.fact !== "restoreDrillPassed") {
    throw new OpenBaoRefusedError(
      `the drill record fact is "${record.fact}", not "restoreDrillPassed", so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
  if (!isText(record.drillName)) {
    throw new OpenBaoRefusedError(
      `the drill record drillName is missing or empty, so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
  if (record.passed !== true) {
    throw new OpenBaoRefusedError(
      `the drill record passed is "${String(record.passed)}", not true, so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
}

function checkDrillSnapshot(
  record: DrillRecord,
  expected: OpenBaoRestoreDrillExpectation,
  now: Date,
): void {
  const snapshotAt = parseSnapshotId(record.snapshotId);
  if (Number.isNaN(snapshotAt)) {
    throw new OpenBaoRefusedError(
      `the drill record snapshotId (snapshot id) is "${record.snapshotId}", not of the form YYYY-MM-DDTHH-MM-SSZ, so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
  if (record.snapshotId !== expected.snapshotId) {
    throw new OpenBaoRefusedError(
      `the drill record snapshot id (snapshotId) is "${record.snapshotId}", not "${expected.snapshotId}", so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
  const drilledAt = parseDate(record.date);
  if (Number.isNaN(drilledAt)) {
    throw new OpenBaoRefusedError(
      `the drill record date is "${record.date}", not an ISO 8601 UTC time, so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
  if (drilledAt > now.getTime()) {
    throw new OpenBaoRefusedError(
      `the drill record date "${record.date}" is in the future after ${now.toISOString()}, so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
  if (now.getTime() - drilledAt > DRILL_MAX_AGE_MS) {
    throw new OpenBaoRefusedError(
      `the drill record date "${record.date}" is older than 30 days, so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
  if (snapshotAt > drilledAt) {
    throw new OpenBaoRefusedError(
      `the drill record snapshotId (snapshot id) "${record.snapshotId}" is after its date "${record.date}", so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
}

function checkDrillSealKey(
  record: DrillRecord,
  expected: OpenBaoRestoreDrillExpectation,
): void {
  if (!isText(record.sealKeyId)) {
    throw new OpenBaoRefusedError(
      `the drill record sealKeyId (seal key id) is missing or empty, so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
  if (record.sealKeyId !== expected.sealKeyId) {
    throw new OpenBaoRefusedError(
      `the drill record seal key id (sealKeyId) is "${record.sealKeyId}", not "${expected.sealKeyId}", so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
}

export function checkDrillRecord(
  record: DrillRecord | undefined,
  expected: OpenBaoRestoreDrillExpectation,
  now: Date,
): void {
  checkExpectedEnvironment(expected);
  if (record === undefined) {
    throw new OpenBaoRefusedError(
      `the drill record is missing, so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
  checkDrillIdentity(record, expected);
  checkDrillSnapshot(record, expected, now);
  checkDrillSealKey(record, expected);
  if (!judgeDrillRecord(record, now)) {
    throw new OpenBaoRefusedError(
      `the drill record does not pass the shared drill record rule, so the OpenBao restore did not run; ${drillRecordAdvice(expected.snapshotId)}`,
    );
  }
}

export function checkRestoreLoginGone(presence: RestoreLoginPresence): void {
  const present: string[] = [];
  if (presence.mount) {
    present.push(`the mount ${RESTORE_LOGIN_NAMES.mount}`);
  }
  if (presence.role) {
    present.push(`the role ${RESTORE_LOGIN_NAMES.role}`);
  }
  if (presence.policy) {
    present.push(`the policy ${RESTORE_LOGIN_NAMES.policy}`);
  }
  if (present.length > 0) {
    throw new OpenBaoRefusedError(
      `the post-restore login check found ${present.join(", ")} still present after the OpenBao restore; Secrets deletes them with the operator login, before the store gets any value; rerun the check after Secrets has deleted them`,
    );
  }
}
