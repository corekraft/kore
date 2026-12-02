const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export function isTimestamp(value: string): boolean {
  if (!TIMESTAMP.test(value)) {
    return false;
  }
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) {
    return false;
  }
  return time.toISOString().slice(0, 10) === value.slice(0, 10);
}

export interface MergedOrigin {
  openedAt: string;
}

export const MERGED_RULES = [
  {
    field: "openedAt",
    check: (v: unknown) => typeof v === "string" && isTimestamp(v),
    hint: "must be an ISO 8601 UTC time such as 2026-01-02T03:04:05.000Z",
    kinds: ["pr.merged"],
    optional: true,
  },
] as const;
