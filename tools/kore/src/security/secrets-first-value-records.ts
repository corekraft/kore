import { judgeDrillRecord } from "./drill-record-rule.js";
import {
  firstValueFacts,
  type FailedRead,
  type FirstValueFact,
  type FirstValueFacts,
  type FirstValueFactsPort,
  type FirstValueFactsRead,
} from "./secrets-first-value-gate.js";
import { failureDetail } from "./secrets-server-failure.js";

export { judgeDrillRecord };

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
