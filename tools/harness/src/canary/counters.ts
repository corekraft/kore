export type DownReason = "request-failed" | "gap" | "missing";

export type ExclusionReason = "maintenance-window" | "documented-outage";

export interface CanaryExclusion {
  start: string;
  end: string;
  reason: ExclusionReason;
  note: string;
}

export type CallOutcome =
  | { ok: true; status: number }
  | { ok: false; status: null; error: string }
  | null;

export interface CanaryLine {
  minute: string;
  results: {
    page: CallOutcome;
    tileWrite: CallOutcome;
    tileRead: CallOutcome;
    stream: CallOutcome;
  };
  sequences: number[];
  gap: boolean;
  digest: string | null;
  pod: string | null;
}

export interface CountInput {
  lines: readonly string[];
  exclusions: readonly CanaryExclusion[];
  fromDay: string;
  toDay: string;
  until: string;
}

export interface DownMinute {
  minute: string;
  reason: DownReason;
}

export interface ExcludedMinute {
  minute: string;
  exclusion: CanaryExclusion;
}

export interface DayCounters {
  day: string;
  expected: number;
  records: number;
  up: number;
  down: number;
  excluded: number;
  downMinutes: DownMinute[];
  excludedMinutes: ExcludedMinute[];
}

export interface UnreadableLine {
  line: number;
}

export interface DuplicateRecord {
  minute: string;
  line: number;
}

export interface CanaryCounters {
  days: DayCounters[];
  unreadable: UnreadableLine[];
  duplicates: DuplicateRecord[];
}

const CALLS = ["page", "tileWrite", "tileRead", "stream"] as const;
const DAY_MS = 86_400_000;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const minutePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;

type CountedCall = { ok: boolean } | null;

interface CountedLine {
  minute: string;
  results: Record<"page" | "tileWrite" | "tileRead" | "stream", CountedCall>;
  gap: boolean;
}

interface ReadLines {
  records: Map<string, CountedLine>;
  unreadable: UnreadableLine[];
  duplicates: DuplicateRecord[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function isCallOutcome(value: unknown): boolean {
  return value === null || (isObject(value) && typeof value.ok === "boolean");
}

function isCountedLine(value: unknown): value is CountedLine {
  if (!isObject(value)) {
    return false;
  }
  const results = value.results;
  return (
    typeof value.minute === "string" &&
    minutePattern.test(value.minute) &&
    isObject(results) &&
    CALLS.every((call) => isCallOutcome(results[call])) &&
    Array.isArray(value.sequences) &&
    typeof value.gap === "boolean"
  );
}

function parseLine(text: string): CountedLine | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
  return isCountedLine(value) ? value : undefined;
}

function readLines(lines: readonly string[]): ReadLines {
  const records = new Map<string, CountedLine>();
  const unreadable: UnreadableLine[] = [];
  const duplicates: DuplicateRecord[] = [];
  lines.forEach((text, index) => {
    const line = index + 1;
    const record = parseLine(text);
    if (record === undefined) {
      unreadable.push({ line });
    } else if (records.has(record.minute)) {
      duplicates.push({ minute: record.minute, line });
    } else {
      records.set(record.minute, record);
    }
  });
  return { records, unreadable, duplicates };
}

const pad = (value: number): string => String(value).padStart(2, "0");

function expectedMinutes(day: string, until: string): string[] {
  const untilDay = until.slice(0, 10);
  if (day > untilDay) {
    return [];
  }
  const minutes: string[] = [];
  for (let hour = 0; hour < 24; hour++) {
    for (let minute = 0; minute < 60; minute++) {
      const value = `${day}T${pad(hour)}:${pad(minute)}Z`;
      if (day < untilDay || value < until) {
        minutes.push(value);
      }
    }
  }
  return minutes;
}

export function dayRange(fromDay: string, toDay: string): string[] {
  const days: string[] = [];
  const last = Date.parse(`${toDay}T00:00Z`);
  for (
    let time = Date.parse(`${fromDay}T00:00Z`);
    time <= last;
    time += DAY_MS
  ) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

function exclusionFor(
  minute: string,
  exclusions: readonly CanaryExclusion[],
): CanaryExclusion | undefined {
  return exclusions.find((item) => item.start <= minute && minute <= item.end);
}

function failed(outcome: CountedCall): boolean {
  return outcome !== null && !outcome.ok;
}

function downReason(record: CountedLine | undefined): DownReason | undefined {
  if (record === undefined) {
    return "missing";
  }
  if (CALLS.some((call) => failed(record.results[call]))) {
    return "request-failed";
  }
  return record.gap ? "gap" : undefined;
}

function countDay(
  day: string,
  until: string,
  records: ReadLines["records"],
  exclusions: readonly CanaryExclusion[],
): DayCounters {
  const minutes = expectedMinutes(day, until);
  const downMinutes: DownMinute[] = [];
  const excludedMinutes: ExcludedMinute[] = [];
  let up = 0;
  let found = 0;
  for (const minute of minutes) {
    const record = records.get(minute);
    if (record !== undefined) {
      found++;
    }
    const exclusion = exclusionFor(minute, exclusions);
    if (exclusion !== undefined) {
      excludedMinutes.push({ minute, exclusion });
      continue;
    }
    const reason = downReason(record);
    if (reason === undefined) {
      up++;
    } else {
      downMinutes.push({ minute, reason });
    }
  }
  return {
    day,
    expected: minutes.length,
    records: found,
    up,
    down: downMinutes.length,
    excluded: excludedMinutes.length,
    downMinutes,
    excludedMinutes,
  };
}

function isRealDay(value: string): boolean {
  const time = Date.parse(`${value}T00:00Z`);
  return (
    Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
  );
}

function isRealMinute(value: string): boolean {
  const time = Date.parse(value);
  return (
    Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 16) === value.slice(0, 16)
  );
}

function assertDay(name: string, value: string): void {
  if (!dayPattern.test(value) || !isRealDay(value)) {
    throw new Error(
      `${name} must be a real UTC day such as 2026-12-06, got ${value}`,
    );
  }
}

function assertMinute(name: string, value: string): void {
  if (!minutePattern.test(value) || !isRealMinute(value)) {
    throw new Error(
      `${name} must be a real UTC minute such as 2026-12-06T10:15Z, got ${value}`,
    );
  }
}

function assertExclusions(exclusions: readonly CanaryExclusion[]): void {
  exclusions.forEach((item, index) => {
    assertMinute(`exclusions[${index}].start`, item.start);
    assertMinute(`exclusions[${index}].end`, item.end);
    if (item.start > item.end) {
      throw new Error(
        `exclusions[${index}].start must not be after its end, got start ${item.start} and end ${item.end}`,
      );
    }
  });
}

export function countCanaryMinutes(input: CountInput): CanaryCounters {
  assertDay("fromDay", input.fromDay);
  assertDay("toDay", input.toDay);
  assertMinute("until", input.until);
  assertExclusions(input.exclusions);
  if (input.fromDay > input.toDay) {
    throw new Error(
      `fromDay must not be after toDay, got ${input.fromDay} and ${input.toDay}`,
    );
  }
  const { records, unreadable, duplicates } = readLines(input.lines);
  const days = dayRange(input.fromDay, input.toDay).map((day) =>
    countDay(day, input.until, records, input.exclusions),
  );
  return { days, unreadable, duplicates };
}
