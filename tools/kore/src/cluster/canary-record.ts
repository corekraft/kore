export const canaryCalls = ["page", "tileWrite", "tileRead", "stream"] as const;

export type CanaryCall = (typeof canaryCalls)[number];

export type CanaryResult =
  { ok: true; status: number } | { ok: false; status: null; error: string };

export type CanaryCallResults = Record<CanaryCall, CanaryResult | null>;

export interface CanaryObservation {
  minute: string;
  results: CanaryCallResults;
  sequences: readonly number[];
  digest: string | null;
  pod: string | null;
}

export interface CanaryRecord {
  minute: string;
  results: CanaryCallResults;
  sequences: number[];
  gap: boolean;
  digest: string | null;
  pod: string | null;
}

const recordFields: readonly string[] = [
  "minute",
  "results",
  "sequences",
  "gap",
  "digest",
  "pod",
];

const callNames: readonly string[] = canaryCalls;

const minutePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
const digestPattern = /^sha256:[0-9a-f]{64}$/;

const resultShape =
  '{"ok":true,"status":<code>}, {"ok":false,"status":null,"error":"<reason>"}, or null when the call did not run';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).every((key) => keys.includes(key));
}

function hasSkippedSequence(sequences: readonly number[]): boolean {
  const sorted = [...sequences].sort((a, b) => a - b);
  return sorted.some((value, index) => {
    const previous = sorted[index - 1];
    return previous !== undefined && value - previous > 1;
  });
}

export function buildCanaryRecord(
  observation: CanaryObservation,
): CanaryRecord {
  const { page, tileWrite, tileRead, stream } = observation.results;
  return {
    minute: observation.minute,
    results: { page, tileWrite, tileRead, stream },
    sequences: [...observation.sequences],
    gap: hasSkippedSequence(observation.sequences),
    digest: observation.digest,
    pod: observation.pod,
  };
}

export function serializeCanaryRecord(record: CanaryRecord): string {
  return JSON.stringify(record);
}

function resultErrors(path: string, value: unknown): string[] {
  if (value === null) {
    return [];
  }
  if (
    isRecord(value) &&
    hasOnlyKeys(value, ["ok", "status"]) &&
    value.ok === true &&
    Number.isInteger(value.status)
  ) {
    return [];
  }
  if (
    isRecord(value) &&
    hasOnlyKeys(value, ["ok", "status", "error"]) &&
    value.ok === false &&
    value.status === null &&
    typeof value.error === "string" &&
    value.error.length > 0
  ) {
    return [];
  }
  return [`${path}: must be ${resultShape}`];
}

function resultsErrors(value: unknown): string[] {
  if (!isRecord(value)) {
    return [
      `results: must be an object with ${canaryCalls.join(", ")}, each a call result or null`,
    ];
  }
  const errors: string[] = [];
  for (const key of Object.keys(value)) {
    if (!callNames.includes(key)) {
      errors.push(`results.${key}: is not a call of the canary record`);
    }
  }
  for (const call of canaryCalls) {
    if (!(call in value)) {
      errors.push(
        `results.${call}: is required; use null when the call did not run`,
      );
    } else {
      errors.push(...resultErrors(`results.${call}`, value[call]));
    }
  }
  return errors;
}

function isIntegerArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => Number.isInteger(item));
}

function sequencesErrors(value: unknown): string[] {
  if (!isIntegerArray(value)) {
    return ["sequences: must be an array of integers, empty when none arrived"];
  }
  return [];
}

function minuteErrors(value: unknown): string[] {
  return typeof value === "string" && minutePattern.test(value)
    ? []
    : ["minute: must be a UTC minute such as 2026-12-06T10:15Z"];
}

function gapErrors(gap: unknown, sequences: unknown): string[] {
  if (typeof gap !== "boolean") {
    return ["gap: must be true or false"];
  }
  if (!isIntegerArray(sequences)) {
    return [];
  }
  return gap === hasSkippedSequence(sequences)
    ? []
    : ["gap: must be true exactly when the sequence numbers skip a value"];
}

function digestErrors(value: unknown): string[] {
  return value === null ||
    (typeof value === "string" && digestPattern.test(value))
    ? []
    : [
        "digest: must be null or an image digest, sha256 then a colon and 64 lowercase hex characters",
      ];
}

function podErrors(value: unknown): string[] {
  return value === null || (typeof value === "string" && value.length > 0)
    ? []
    : ["pod: must be null or the name of the pod that served the call"];
}

function fieldErrors(record: Record<string, unknown>): string[] {
  const checks: [string, () => string[]][] = [
    ["minute", () => minuteErrors(record.minute)],
    ["results", () => resultsErrors(record.results)],
    ["sequences", () => sequencesErrors(record.sequences)],
    ["gap", () => gapErrors(record.gap, record.sequences)],
    ["digest", () => digestErrors(record.digest)],
    ["pod", () => podErrors(record.pod)],
  ];
  return checks
    .filter(([field]) => field in record)
    .flatMap(([, check]) => check());
}

export function canaryRecordErrors(value: unknown): string[] {
  if (!isRecord(value)) {
    return [
      "the record must be an object with minute, results, sequences, gap, digest and pod",
    ];
  }
  const unknownFields = Object.keys(value)
    .filter((key) => !recordFields.includes(key))
    .map((key) => `${key}: is not a field of the canary record`);
  const missing = recordFields
    .filter((field) => !(field in value))
    .map((field) => `${field}: is required`);
  return [...unknownFields, ...missing, ...fieldErrors(value)];
}
