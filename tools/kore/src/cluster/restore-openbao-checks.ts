import { judgeDrillRecord, type DrillRecord } from "../security/index.js";
import { OpenBaoRefusedError } from "./backup-openbao-manifest.js";

const DRILL_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const SNAPSHOT_ID_SHAPE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;
const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

export const RESTORE_LOGIN_NAMES = {
  mount: "kore-backup-restore",
  role: "kore-backup-openbao-restore",
  policy: "kore-backup-openbao-restore",
} as const;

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

function checkDrillIdentity(
  record: DrillRecord,
  expected: OpenBaoRestoreDrillExpectation,
): void {
  if (!isAllowedEnvironment(record.environment)) {
    throw new OpenBaoRefusedError(
      `the drill record environment is "${record.environment}", not "nonprod" or "local", the values of SECRETS_API_ENVIRONMENT, so the OpenBao restore did not run; set SECRETS_API_ENVIRONMENT to nonprod or local and pick a drill record of that environment`,
    );
  }
  if (!isAllowedEnvironment(expected.environment)) {
    throw new OpenBaoRefusedError(
      `the environment SECRETS_API_ENVIRONMENT is "${expected.environment}", not "nonprod" or "local", so the OpenBao restore did not run; set SECRETS_API_ENVIRONMENT to nonprod or local, then rerun it`,
    );
  }
  if (record.environment !== expected.environment) {
    throw new OpenBaoRefusedError(
      `the drill record environment is "${record.environment}", not "${expected.environment}", so the OpenBao restore did not run; pick a drill record of ${expected.environment}`,
    );
  }
  if (record.fact !== "restoreDrillPassed") {
    throw new OpenBaoRefusedError(
      `the drill record fact is "${record.fact}", not "restoreDrillPassed", so the OpenBao restore did not run; use a drill record of the fact restoreDrillPassed, then rerun it`,
    );
  }
  if (!isText(record.drillName)) {
    throw new OpenBaoRefusedError(
      "the drill record drillName is missing or empty, so the OpenBao restore did not run; name the drill in the record, then rerun it",
    );
  }
  if (record.passed !== true) {
    throw new OpenBaoRefusedError(
      `the drill record passed is "${String(record.passed)}", not true, so the OpenBao restore did not run; record a drill that passed, then rerun it`,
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
      `the drill record snapshotId (snapshot id) is "${record.snapshotId}", not of the form YYYY-MM-DDTHH-MM-SSZ, so the OpenBao restore did not run; record the snapshot id in the form 2027-01-01T03-00-00Z`,
    );
  }
  if (record.snapshotId !== expected.snapshotId) {
    throw new OpenBaoRefusedError(
      `the drill record snapshot id (snapshotId) is "${record.snapshotId}", not "${expected.snapshotId}", so the OpenBao restore did not run; run the restore drill with the snapshot ${expected.snapshotId} first, which records the pass, then rerun the restore`,
    );
  }
  const drilledAt = parseDate(record.date);
  if (Number.isNaN(drilledAt)) {
    throw new OpenBaoRefusedError(
      `the drill record date is "${record.date}", not an ISO 8601 UTC time, so the OpenBao restore did not run; record the drill date in the form 2027-01-01T03:00:00Z`,
    );
  }
  if (drilledAt > now.getTime()) {
    throw new OpenBaoRefusedError(
      `the drill record date "${record.date}" is in the future after ${now.toISOString()}, so the OpenBao restore did not run; record a drill date that is not in the future, then rerun it`,
    );
  }
  if (now.getTime() - drilledAt > DRILL_MAX_AGE_MS) {
    throw new OpenBaoRefusedError(
      `the drill record date "${record.date}" is older than 30 days, so the OpenBao restore did not run; run a new restore drill and record it, then rerun it`,
    );
  }
  if (snapshotAt > drilledAt) {
    throw new OpenBaoRefusedError(
      `the drill record snapshotId (snapshot id) "${record.snapshotId}" is after its date "${record.date}", so the OpenBao restore did not run; record a drill date at or after the snapshot time, then rerun it`,
    );
  }
}

function checkDrillSealKey(
  record: DrillRecord,
  expected: OpenBaoRestoreDrillExpectation,
): void {
  if (!isText(record.sealKeyId)) {
    throw new OpenBaoRefusedError(
      "the drill record sealKeyId (seal key id) is missing or empty, so the OpenBao restore did not run; record the current seal key id, then rerun it",
    );
  }
  if (record.sealKeyId !== expected.sealKeyId) {
    throw new OpenBaoRefusedError(
      `the drill record seal key id (sealKeyId) is "${record.sealKeyId}", not "${expected.sealKeyId}", so the OpenBao restore did not run; pick a drill record taken under the current seal key`,
    );
  }
}

export function checkDrillRecord(
  record: DrillRecord | undefined,
  expected: OpenBaoRestoreDrillExpectation,
  now: Date,
): void {
  if (record === undefined) {
    throw new OpenBaoRefusedError(
      "the drill record is missing, so the OpenBao restore did not run; record a passing restore drill that matches this restore, then rerun it",
    );
  }
  checkDrillIdentity(record, expected);
  checkDrillSnapshot(record, expected, now);
  checkDrillSealKey(record, expected);
  if (!judgeDrillRecord(record, now)) {
    throw new OpenBaoRefusedError(
      "the drill record does not pass the shared drill record rule, so the OpenBao restore did not run; record a passing restore drill that matches this restore, then rerun it",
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
      `the post-restore login check found ${present.join(", ")} still present after the OpenBao restore; delete the restore mount, role and policy, then rerun the check`,
    );
  }
}
