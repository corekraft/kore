import type { FileSystem } from "../runtime/index.js";
import type { CanaryExclusion, ExclusionReason } from "./counters.js";

export const EXCLUSIONS_PATH = "infra/catalog/canary-exclusions.json";
export const EXCLUSIONS_SCHEMA_PATH =
  "infra/catalog/schemas/canary-exclusions.schema.json";
export const EXCLUSION_FIELDS = ["start", "end", "reason", "note"] as const;
export const EXCLUSION_REASONS: readonly ExclusionReason[] = [
  "maintenance-window",
  "documented-outage",
];

const MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const show = (value: unknown): string => JSON.stringify(value) ?? "undefined";

function isRealMinute(value: string): boolean {
  const time = Date.parse(value);
  return (
    Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 16) === value.slice(0, 16)
  );
}

function fail(message: string): never {
  throw new Error(`${EXCLUSIONS_PATH}: ${message}`);
}

function checkFields(item: Record<string, unknown>, at: string): void {
  for (const field of EXCLUSION_FIELDS) {
    if (!(field in item)) {
      fail(
        `${at}.${field} is missing. Add it; each item needs start, end, reason and note.`,
      );
    }
  }
  for (const key of Object.keys(item)) {
    if (!(EXCLUSION_FIELDS as readonly string[]).includes(key)) {
      fail(
        `${at} has an unknown field ${show(key)}. Remove it; the fields are start, end, reason and note.`,
      );
    }
  }
}

function checkMinute(
  item: Record<string, unknown>,
  at: string,
  field: "start" | "end",
): string {
  const value = item[field];
  if (
    typeof value !== "string" ||
    !MINUTE.test(value) ||
    !isRealMinute(value)
  ) {
    fail(
      `${at}.${field} must be a real UTC minute such as 2026-12-06T10:15Z, got ${show(value)}. Write it in that form.`,
    );
  }
  return value;
}

function checkReason(
  item: Record<string, unknown>,
  at: string,
): ExclusionReason {
  const value = item["reason"];
  const reason = EXCLUSION_REASONS.find((known) => known === value);
  if (reason === undefined) {
    fail(
      `${at}.reason must be one of ${EXCLUSION_REASONS.join(", ")}, got ${show(value)}. Set it to one of those.`,
    );
  }
  return reason;
}

function checkNote(item: Record<string, unknown>, at: string): string {
  const value = item["note"];
  if (typeof value !== "string") {
    fail(
      `${at}.note must be a text, got ${show(value)}. Write it as a JSON string.`,
    );
  }
  return value;
}

function checkItem(value: unknown, index: number): CanaryExclusion {
  const at = `exclusions[${index}]`;
  if (!isObject(value)) {
    fail(
      `${at} must be an object with the fields start, end, reason and note, got ${show(value)}. Write it as an object.`,
    );
  }
  checkFields(value, at);
  const start = checkMinute(value, at, "start");
  const end = checkMinute(value, at, "end");
  if (start > end) {
    fail(
      `${at}.end must not be before ${at}.start, got start ${start} and end ${end}. Set end to the same minute as start or a later one.`,
    );
  }
  return {
    start,
    end,
    reason: checkReason(value, at),
    note: checkNote(value, at),
  };
}

export function parseCanaryExclusions(text: string): CanaryExclusion[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    fail(
      `not valid JSON: ${error.message}. Fix the syntax; the file holds a JSON list, such as [].`,
    );
  }
  if (!Array.isArray(value)) {
    fail(
      `must hold a JSON list, such as [], got ${show(value)}. Wrap the items in [ and ].`,
    );
  }
  return value.map((item, index) => checkItem(item, index));
}

export async function loadCanaryExclusions(
  fs: Pick<FileSystem, "readFile">,
  root: string,
): Promise<CanaryExclusion[]> {
  return parseCanaryExclusions(await fs.readFile(`${root}/${EXCLUSIONS_PATH}`));
}
