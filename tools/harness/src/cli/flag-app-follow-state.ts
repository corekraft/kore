import type { ReturnNotice, SeriesInput } from "../flag/index.js";
import { FLAG_STAGES } from "../flag/index.js";
import type { FlagAppOutcome, Refusal } from "./flag-app-client.js";

const NOT_FOLLOWED =
  "so nothing is followed. Check the answer of the flag service, then run the command again.";

export interface FlagState {
  flag: string;
  stage: number;
  revision: number;
  clock_starts_at: string | null;
}

export type NoticesOutcome = { notices: ReturnNotice[] } | { problem: string };

export type FlagStateOutcome =
  { state: FlagState } | { refusal: Refusal } | { problem: string };

export interface FlagReader {
  read(app: string, flag: string): Promise<FlagAppOutcome>;
}

export function noticesOf(body: unknown): NoticesOutcome {
  const rows = isRecord(body) ? body["notices"] : undefined;
  if (!Array.isArray(rows)) {
    return {
      problem: `The flag service answered without a notices list, ${NOT_FOLLOWED}`,
    };
  }
  const notices: ReturnNotice[] = [];
  for (const row of rows) {
    const notice = noticeOf(row);
    if ("problem" in notice) {
      return notice;
    }
    notices.push(notice);
  }
  return { notices };
}

export function flagListOf(
  series: SeriesInput[],
  notices: ReturnNotice[],
): string[] {
  const flags = [...series, ...notices].map((item) => item.flag);
  return [...new Set(flags)];
}

export function seriesItemOf(
  flag: string,
  stage: number,
  series: SeriesInput[],
): SeriesInput {
  const item = series.find(
    (entry) => entry.flag === flag && entry.stage === stage,
  );
  return item ?? { flag, stage, result: "absent" };
}

export function stageNameOf(stage: number): string | undefined {
  return stage >= 1 && stage <= 3 ? FLAG_STAGES[stage - 1] : undefined;
}

export function ageSecondsOf(
  now: Date,
  clockStartsAt: string | null,
): number | undefined {
  if (clockStartsAt === null) {
    return undefined;
  }
  const started = Date.parse(clockStartsAt);
  return Number.isNaN(started)
    ? undefined
    : Math.floor((now.getTime() - started) / 1000);
}

export async function readFlagState(
  client: FlagReader,
  app: string,
  flag: string,
): Promise<FlagStateOutcome> {
  const outcome = await client.read(app, flag);
  if (!outcome.ok) {
    return { refusal: outcome.refusal };
  }
  const fields = isRecord(outcome.body) ? outcome.body : {};
  const { stage, revision, clock_starts_at } = fields;
  if (!isWholeNumber(stage)) {
    return badFlagField(flag, "stage");
  }
  if (!isWholeNumber(revision)) {
    return badFlagField(flag, "revision");
  }
  if (typeof clock_starts_at !== "string" && clock_starts_at !== null) {
    return badFlagField(flag, "clock_starts_at");
  }
  return { state: { flag, stage, revision, clock_starts_at } };
}

function noticeOf(row: unknown): ReturnNotice | { problem: string } {
  const fields = isRecord(row) ? row : {};
  const { flag, stage, record_id, opened_at } = fields;
  if (typeof flag !== "string") {
    return badNoticeField("flag");
  }
  if (!isWholeNumber(stage)) {
    return badNoticeField("stage");
  }
  if (!isWholeNumber(record_id)) {
    return badNoticeField("record_id");
  }
  if (typeof opened_at !== "string") {
    return badNoticeField("opened_at");
  }
  return { flag, stage, record_id, opened_at };
}

function badNoticeField(field: string): { problem: string } {
  return {
    problem: `The flag service answered a return notice whose "${field}" is not as expected, ${NOT_FOLLOWED}`,
  };
}

function badFlagField(flag: string, field: string): { problem: string } {
  return {
    problem: `The flag service answered flag ${flag} with a "${field}" that is not as expected, ${NOT_FOLLOWED}`,
  };
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
