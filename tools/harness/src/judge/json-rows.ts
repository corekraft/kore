export type Row = Record<string, unknown>;

export function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function recordOf(stdout: string): Row | undefined {
  try {
    const value: unknown = JSON.parse(stdout);
    return isRow(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function arrayOf(stdout: string): unknown[] | undefined {
  try {
    const value: unknown = JSON.parse(stdout);
    return Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
