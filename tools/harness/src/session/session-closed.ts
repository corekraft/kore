import type { Clock } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import type { SessionRecord } from "./registry.js";
import { STUCK_START_AGE_MS } from "./stuck-start.js";

/**
 * Whether a session is closed. A record is closed when it carries closedAt, when it is an hc record that names no
 * terminal and is not starting, when it is a starting hc record with no terminal that is stuck (see isStuckStart), or
 * when its hc terminal has finished or is not found. A live terminal or any other lookup error leaves it open, so its
 * name keeps blocking. A record with no hc backend stays open until it is closed. Read-only: the registry is not written
 * here.
 *
 * A starting record with no terminal stays open unless stuckStartFrees (the session-stuck-start-frees flag) is on; with it
 * off, the stuck rule is not read and the record stays open as on main.
 */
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

/**
 * A starting record with no terminal is stuck once its createdAt is at least STUCK_START_AGE_MS old, read from the record
 * alone, and then hc lists no live terminal labelled kore-session=<name>. The age is checked first, so a fresh record asks
 * hc nothing. An unparseable createdAt, or any hc error, keeps it open (#2848).
 */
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
