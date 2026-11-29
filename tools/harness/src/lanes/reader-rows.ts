// The row shapes `lanes sync`'s reader takes from gh and bd. Each helper either
// returns a typed value or stops the sync with a LanesError that names what is
// unreadable. Pure: no process call, so the reader's runner stays the only I/O.

import { LanesError } from "./lanes-error.js";

export type Row = Record<string, unknown>;

/** The rows of a JSON array read; anything else is unreadable and stops the sync. */
export function rowsOf(output: string, what: string): Row[] {
  let value: unknown;
  try {
    value = JSON.parse(output);
  } catch {
    value = undefined;
  }
  if (!Array.isArray(value)) {
    throw new LanesError(
      `${what} returned unreadable output, not a JSON list; run it by hand to see what it printed, then rerun.`,
    );
  }
  return value.filter(
    (row): row is Row => typeof row === "object" && row !== null,
  );
}

/** The object rows of a nested list; an absent or non-list field holds none. */
export function rowsIn(value: unknown): Row[] {
  return Array.isArray(value)
    ? value.filter((row): row is Row => typeof row === "object" && row !== null)
    : [];
}

/** The value, when it is one of the allowed states; anything else stops the sync rather than guessing. */
export function enumOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  what: string,
): T {
  const found = allowed.find((state) => state === value);
  if (found === undefined) {
    throw new LanesError(
      `${what} has state ${JSON.stringify(value)}; the allowed states are ${allowed.join(", ")}. The reader must be updated to handle ${JSON.stringify(value)} before sync can read it.`,
    );
  }
  return found;
}

export function numberOf(row: Row, what: string): number {
  const value = row["number"];
  if (typeof value !== "number") {
    throw new LanesError(
      `gh returned ${what} with no number, so gh's JSON shape has changed; the reader must be updated to read it before sync can run.`,
    );
  }
  return value;
}

/** gh's sub-issue total; a missing one stops the sync, since guessing none would place a parent. */
export function subIssueTotalOf(row: Row, number: number): number {
  const summary: unknown = row["subIssuesSummary"];
  if (
    typeof summary === "object" &&
    summary !== null &&
    "total" in summary &&
    typeof summary.total === "number"
  ) {
    return summary.total;
  }
  throw new LanesError(
    `gh returned issue #${number} with no sub-issue total, so gh's JSON shape has changed; the reader must be updated to read it before sync can run.`,
  );
}

/** Label names from GitHub's `[{name}]` shape. */
export function labelNames(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((label: unknown) =>
    typeof label === "object" &&
    label !== null &&
    "name" in label &&
    typeof label.name === "string"
      ? [label.name]
      : [],
  );
}

export function fieldOf(row: Row, key: string): string {
  const value = row[key];
  return typeof value === "string" ? value : "";
}
