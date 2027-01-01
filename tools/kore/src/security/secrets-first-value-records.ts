import {
  firstValueFacts,
  type FailedRead,
  type FirstValueFact,
  type FirstValueFacts,
  type FirstValueFactsPort,
  type FirstValueFactsRead,
} from "./secrets-first-value-gate.js";
import { failureDetail } from "./secrets-server-failure.js";

export interface DrillRecord {
  fact: FirstValueFact;
  environment: string;
  drillName: string;
  date: string;
  snapshotId: string;
  sealKeyId: string;
  passed?: boolean;
}

export interface DrillRecordsPort {
  read(): Promise<readonly DrillRecord[]>;
}

export interface CurrentKeyIdPort {
  read(): Promise<string | undefined>;
}

export const noDrillRecords: DrillRecordsPort = {
  async read() {
    return [];
  },
};

export const noCurrentKeyId: CurrentKeyIdPort = {
  async read() {
    return undefined;
  },
};

export interface RecordedFactsInputs {
  records: DrillRecordsPort;
  currentKey: CurrentKeyIdPort;
  now: () => Date;
  log: (line: string) => void;
}

const maxRecordAgeMs = 30 * 24 * 60 * 60 * 1000;
const snapshotIdShape = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;

function isText(value: string | undefined): boolean {
  return typeof value === "string" && value !== "";
}

function isFresh(date: string, now: Date): boolean {
  const at = Date.parse(date);
  if (Number.isNaN(at)) {
    return false;
  }
  const age = now.getTime() - at;
  return age >= 0 && age <= maxRecordAgeMs;
}

function snapshotNotAfterRecord(snapshotId: string, date: string): boolean {
  const at = Date.parse(
    snapshotId.replace(/T(\d{2})-(\d{2})-(\d{2})Z$/, "T$1:$2:$3Z"),
  );
  const recordedAt = Date.parse(date);
  return !Number.isNaN(at) && !Number.isNaN(recordedAt) && at <= recordedAt;
}

function didPass(record: DrillRecord): boolean {
  return record.passed === true;
}

export function judgeDrillRecord(record: DrillRecord, now: Date): boolean {
  return (
    isText(record.environment) &&
    isText(record.drillName) &&
    isText(record.snapshotId) &&
    isText(record.sealKeyId) &&
    snapshotIdShape.test(record.snapshotId) &&
    didPass(record) &&
    isFresh(record.date, now) &&
    snapshotNotAfterRecord(record.snapshotId, record.date)
  );
}

function holdsFact(
  record: DrillRecord,
  fact: FirstValueFact,
  environment: string,
  currentKeyId: string | undefined,
  now: Date,
): boolean {
  return (
    record.fact === fact &&
    record.environment === environment &&
    currentKeyId === record.sealKeyId &&
    judgeDrillRecord(record, now)
  );
}

async function readOrNothing<T>(
  read: () => Promise<T>,
  nothing: T,
  source: FailedRead,
  log: (line: string) => void,
): Promise<{ value: T; failedRead: FailedRead | undefined }> {
  try {
    return { value: await read(), failedRead: undefined };
  } catch (error: unknown) {
    log(
      `The read of the ${source} failed with ${failureDetail(error)}. The first-value gate counts the facts as missing.`,
    );
    return { value: nothing, failedRead: source };
  }
}

export function recordedFirstValueFacts(
  inputs: RecordedFactsInputs,
): FirstValueFactsPort {
  return {
    async read(environment: string): Promise<FirstValueFactsRead> {
      const [recordsRead, currentKeyRead] = await Promise.all([
        readOrNothing(
          () => inputs.records.read(),
          [],
          "drill records",
          inputs.log,
        ),
        readOrNothing(
          () => inputs.currentKey.read(),
          undefined,
          "current key",
          inputs.log,
        ),
      ]);
      const failedReads = [
        recordsRead.failedRead,
        currentKeyRead.failedRead,
      ].filter((read): read is FailedRead => read !== undefined);
      const records = recordsRead.value;
      const currentKeyId = currentKeyRead.value;
      const now = inputs.now();
      const facts: FirstValueFacts = {};
      for (const fact of firstValueFacts) {
        facts[fact] = records.some((record) =>
          holdsFact(record, fact, environment, currentKeyId, now),
        );
      }
      return { facts, failedReads };
    },
  };
}
