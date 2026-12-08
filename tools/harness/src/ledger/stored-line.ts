import { parseEvent, type LedgerEvent } from "./schema.js";

export function parseStoredLine(line: string): LedgerEvent | undefined {
  if (line === "") {
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  const parsed = parseEvent(value, "stored");
  return parsed.ok ? (parsed.event as LedgerEvent) : undefined;
}
