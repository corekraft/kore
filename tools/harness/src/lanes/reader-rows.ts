import { LanesError } from "./lanes-error.js";

export type Row = Record<string, unknown>;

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

export function rowsIn(value: unknown): Row[] {
  return Array.isArray(value)
    ? value.filter((row): row is Row => typeof row === "object" && row !== null)
    : [];
}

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
