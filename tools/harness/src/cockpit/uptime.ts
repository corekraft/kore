import type { CanaryLine } from "../canary/index.js";

export type UptimeState = "up" | "down" | "unknown" | "not-measured";

export interface UptimeResult {
  state: UptimeState;
  lastRecord: string | null;
  recoveredAt: string | null;
}

export interface UptimeInput {
  now: string;
  environments: readonly string[];
  logs: Readonly<Record<string, readonly string[]>>;
}

const STALE_MINUTES = 3;
const RECOVERY_WINDOW_MINUTES = 60;
const MINUTE_MS = 60_000;
const CALLS = ["page", "tileWrite", "tileRead", "stream"] as const;
const minutePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;

export function classifyUptime(
  input: UptimeInput,
): Record<string, UptimeResult> {
  assertMinute("now", input.now);
  return Object.fromEntries(
    input.environments.map((environment) => [
      environment,
      classifyEnvironment(input.now, input.logs, environment),
    ]),
  );
}

function assertMinute(name: string, value: string): void {
  if (!minutePattern.test(value) || Number.isNaN(Date.parse(value))) {
    throw new Error(
      `${name} must be a real UTC minute such as 2026-12-17T10:00Z, got ${value}`,
    );
  }
}

function classifyEnvironment(
  now: string,
  logs: UptimeInput["logs"],
  environment: string,
): UptimeResult {
  if (!Object.hasOwn(logs, environment)) {
    return { state: "not-measured", lastRecord: null, recoveredAt: null };
  }
  const records = readRecords(logs[environment] ?? []);
  const latest = records.at(-1);
  if (latest === undefined) {
    return { state: "unknown", lastRecord: null, recoveredAt: null };
  }
  if (minutesBetween(latest.minute, now) > STALE_MINUTES) {
    return { state: "unknown", lastRecord: latest.minute, recoveredAt: null };
  }
  if (failed(latest)) {
    return { state: "down", lastRecord: latest.minute, recoveredAt: null };
  }
  return {
    state: "up",
    lastRecord: latest.minute,
    recoveredAt: recoveryTime(records, latest),
  };
}

type LogRecord = Pick<CanaryLine, "minute" | "results" | "gap">;

function readRecords(lines: readonly string[]): LogRecord[] {
  const byMinute = new Map<string, LogRecord>();
  for (const text of lines) {
    const record = parseRecord(text);
    if (record !== undefined && !byMinute.has(record.minute)) {
      byMinute.set(record.minute, record);
    }
  }
  return [...byMinute.values()].sort((a, b) =>
    a.minute.localeCompare(b.minute),
  );
}

function parseRecord(text: string): LogRecord | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(value)) {
    return undefined;
  }
  return value as unknown as LogRecord;
}

function isRecord(value: unknown): value is LogRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { minute, results, gap } = value as Record<string, unknown>;
  return (
    typeof minute === "string" &&
    minutePattern.test(minute) &&
    typeof gap === "boolean" &&
    typeof results === "object" &&
    results !== null &&
    CALLS.every((call) => isOutcome((results as Record<string, unknown>)[call]))
  );
}

function isOutcome(value: unknown): boolean {
  return (
    value === null ||
    (typeof value === "object" &&
      value !== null &&
      typeof (value as Record<string, unknown>).ok === "boolean")
  );
}

function failed(record: LogRecord): boolean {
  return (
    record.gap ||
    CALLS.some((call) => {
      const outcome = record.results[call];
      return outcome !== null && !outcome.ok;
    })
  );
}

function recoveryTime(
  records: readonly LogRecord[],
  latest: LogRecord,
): string | null {
  let failureIndex = -1;
  records.forEach((record, index) => {
    if (failed(record)) {
      failureIndex = index;
    }
  });
  const failure = failureIndex === -1 ? undefined : records[failureIndex];
  const recovered = records[failureIndex + 1];
  const windowStart =
    Date.parse(latest.minute) - RECOVERY_WINDOW_MINUTES * MINUTE_MS;
  if (
    failure === undefined ||
    recovered === undefined ||
    Date.parse(failure.minute) < windowStart
  ) {
    return null;
  }
  return recovered.minute;
}

function minutesBetween(earlier: string, later: string): number {
  return (Date.parse(later) - Date.parse(earlier)) / MINUTE_MS;
}
