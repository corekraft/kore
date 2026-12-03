import type { Clock } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import type { SessionRecord } from "./registry.js";
import { STUCK_START_AGE_MS } from "./stuck-start.js";

export async function isSessionClosed(
  record: SessionRecord,
  terminals: Terminals,
  clock: Clock,
  stuckStartFrees = false,
): Promise<boolean> {
  if (record.closedAt !== undefined) {
    return true;
  }
  if (record.backend !== "hc") {
    return false;
  }
  if (record.terminal === undefined) {
    if (record.starting !== true) {
      return true;
    }
    return stuckStartFrees ? isStuckStart(record, terminals, clock) : false;
  }
  const found = await terminals.get(record.terminal);
  if ("error" in found) {
    return found.error.kind === "not-found";
  }
  return found.state === "finished";
}

async function isStuckStart(
  record: SessionRecord,
  terminals: Terminals,
  clock: Clock,
): Promise<boolean> {
  const created = Date.parse(record.createdAt);
  if (
    Number.isNaN(created) ||
    clock.now().getTime() - created < STUCK_START_AGE_MS
  ) {
    return false;
  }
  const listed = await terminals.list({
    labels: { "kore-session": record.name },
  });
  return (
    !("error" in listed) &&
    !listed.some((terminal) => terminal.state === "live")
  );
}
