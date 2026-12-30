import type {
  DrillRecord,
  DrillRecordsPort,
} from "./secrets-first-value-records.js";

export const restoreDrillFilePath =
  "/etc/secrets-api-restore-drill/restore-drill.json";

const requiredText = [
  "environment",
  "drill",
  "date",
  "snapshotId",
  "sealKeyId",
  "valueSha256",
  "run",
] as const;

const knownFields = ["schemaVersion", ...requiredText, "snapshotJob"];

interface RestoreDrillObject {
  schemaVersion: 1;
  environment: string;
  drill: string;
  date: string;
  snapshotId: string;
  sealKeyId: string;
  valueSha256: string;
  run: string;
  snapshotJob?: string;
}

function isRestoreDrillObject(value: unknown): value is RestoreDrillObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const object = value as Record<string, unknown>;
  return (
    Object.keys(object).every((field) => knownFields.includes(field)) &&
    object.schemaVersion === 1 &&
    requiredText.every((field) => typeof object[field] === "string") &&
    (object.snapshotJob === undefined ||
      (typeof object.snapshotJob === "string" && object.snapshotJob !== ""))
  );
}

export function parseRestoreDrillFile(text: string): DrillRecord[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return [];
  }
  if (!isRestoreDrillObject(value)) {
    return [];
  }
  const shared = {
    environment: value.environment,
    drill: value.drill,
    date: value.date,
    snapshotId: value.snapshotId,
    sealKeyId: value.sealKeyId,
  };
  const records: DrillRecord[] = [{ fact: "restoreDrillPassed", ...shared }];
  if (value.snapshotJob !== undefined) {
    records.push({ fact: "snapshotJobRan", ...shared });
  }
  return records;
}

export function restoreDrillFileRecords(read: () => string): DrillRecordsPort {
  return {
    async read() {
      let text: string;
      try {
        text = read();
      } catch {
        return [];
      }
      return parseRestoreDrillFile(text);
    },
  };
}
