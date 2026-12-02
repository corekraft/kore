import type { TerminalEvent } from "./port.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseEventLine(line: string): TerminalEvent[] | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!isRecord(value)) {
    return undefined;
  }
  if (Array.isArray(value["terminals"])) {
    const events: TerminalEvent[] = [];
    for (const entry of value["terminals"]) {
      const address = isRecord(entry) ? entry["address"] : undefined;
      if (typeof address !== "string") {
        return undefined;
      }
      events.push({ kind: "changed", terminal: address });
    }
    return events;
  }
  if (value["method"] === "heartbeat") {
    return [];
  }
  const params = value["params"];
  if (
    value["method"] === "event" &&
    isRecord(params) &&
    typeof params["terminal"] === "string" &&
    typeof params["type"] === "string"
  ) {
    return [
      {
        kind: params["type"] === "finished" ? "finished" : "changed",
        terminal: params["terminal"],
      },
    ];
  }
  return undefined;
}
