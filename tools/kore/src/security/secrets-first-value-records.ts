import {
  firstValueFacts,
  type FirstValueFact,
  type FirstValueFacts,
  type FirstValueFactsPort,
} from "./secrets-first-value-gate.js";

export interface DrillRecord {
  fact: FirstValueFact;
  environment: string;
  drill: string;
  date: string;
  snapshotId: string;
  sealKeyId: string;
  passed?: boolean;
  result?: string;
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
}

const maxRecordAgeMs = 30 * 24 * 60 * 60 * 1000;
const snapshotIdShape = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;

function isFresh(date: string, now: Date): boolean {
  const at = Date.parse(date);
  if (Number.isNaN(at)) {
    return false;
  }
  const age = now.getTime() - at;
  return age >= 0 && age <= maxRecordAgeMs;
}

function didPass(record: DrillRecord): boolean {
  return (
    record.passed !== false &&
    (record.result === undefined || record.result === "passed")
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
    record.environment !== "" &&
    record.environment === environment &&
    record.drill !== "" &&
    currentKeyId !== undefined &&
    currentKeyId !== "" &&
    record.sealKeyId === currentKeyId &&
    snapshotIdShape.test(record.snapshotId) &&
    didPass(record) &&
    isFresh(record.date, now)
  );
}

async function readOrNothing<T>(
  read: () => Promise<T>,
  nothing: T,
): Promise<T> {
  try {
    return await read();
  } catch {
    return nothing;
  }
}

export function recordedFirstValueFacts(
  inputs: RecordedFactsInputs,
): FirstValueFactsPort {
  return {
    async read(environment: string): Promise<FirstValueFacts> {
      const [records, currentKeyId] = await Promise.all([
        readOrNothing(() => inputs.records.read(), []),
        readOrNothing(() => inputs.currentKey.read(), undefined),
      ]);
      const now = inputs.now();
      const facts: FirstValueFacts = {};
      for (const fact of firstValueFacts) {
        facts[fact] = records.some((record) =>
          holdsFact(record, fact, environment, currentKeyId, now),
        );
      }
      return facts;
    },
  };
}
