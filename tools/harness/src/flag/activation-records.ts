import type { FileSystem } from "../runtime/index.js";
import { FlagError } from "./overlay.js";

export const ACTIVATION_RECORDS = "infra/activations.yaml";
export const MEASUREMENT_PROOF = "measurement";

export interface ActivationRecord {
  flag: string;
  environment: string;
  activatedAt: string;
  proof: string;
}

interface RecordFile {
  activations: ActivationRecord[];
}

const FIELDS = ["flag", "environment", "activatedAt", "proof"] as const;

function parseEntry(entry: unknown, position: number): ActivationRecord {
  const fields = typeof entry === "object" && entry !== null ? entry : {};
  for (const field of FIELDS) {
    const value = (fields as Record<string, unknown>)[field];
    if (typeof value !== "string" || value === "") {
      throw new FlagError(
        `${ACTIVATION_RECORDS}: entry ${position} has no ${field}. Add a ${field} to it, then rerun.`,
      );
    }
  }
  return fields as ActivationRecord;
}

export function parseActivationRecords(
  text: string | null,
): ActivationRecord[] {
  if (text === null) {
    return [];
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new FlagError(
      `${ACTIVATION_RECORDS} is not JSON-compatible YAML. Fix the syntax, then rerun.`,
    );
  }
  const list =
    typeof value === "object" && value !== null
      ? (value as Partial<RecordFile>).activations
      : undefined;
  if (!Array.isArray(list)) {
    throw new FlagError(
      `${ACTIVATION_RECORDS} must hold an \`activations\` list. Fix the file, then rerun.`,
    );
  }
  return list.map((entry, index) => parseEntry(entry, index + 1));
}

export function activationLabels(
  records: readonly ActivationRecord[],
): Set<string> {
  return new Set(
    records.map((record) => `${record.flag}@${record.environment}`),
  );
}

function isMeasurement(proof: string): boolean {
  return proof === MEASUREMENT_PROOF;
}

function changesMeasurement(
  last: ActivationRecord,
  record: ActivationRecord,
): boolean {
  return isMeasurement(last.proof) !== isMeasurement(record.proof);
}

export function withActivationRecord(
  text: string | null,
  record: ActivationRecord,
): string | undefined {
  const records = parseActivationRecords(text);
  const label = `${record.flag}@${record.environment}`;
  const sameTurnOn = records.filter(
    (entry) => `${entry.flag}@${entry.environment}` === label,
  );
  const last = sameTurnOn.at(-1);
  if (last !== undefined && !changesMeasurement(last, record)) {
    return undefined;
  }
  const file: RecordFile = { activations: [...records, record] };
  return `${JSON.stringify(file, null, 2)}\n`;
}

export async function writeActivationRecord(
  fs: Pick<FileSystem, "exists" | "readFile" | "writeFile">,
  base: string,
  record: ActivationRecord,
): Promise<void> {
  const path = `${base}/${ACTIVATION_RECORDS}`;
  const text = (await fs.exists(path)) ? await fs.readFile(path) : null;
  const next = withActivationRecord(text, record);
  if (next !== undefined) {
    await fs.writeFile(path, next);
  }
}
