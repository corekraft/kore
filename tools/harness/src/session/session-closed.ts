import type { Terminals } from "../terminal/index.js";
import type { SessionRecord } from "./registry.js";

/**
 * Whether a session is closed. A record is closed when it carries closedAt, or when it is an hc record that names no
 * terminal and is not starting, or when its hc terminal has finished or is not found. A live terminal or any other
 * lookup error leaves it open, so its name keeps blocking. A record with no hc backend stays open until it is closed,
 * and a starting record with no terminal stays open too. Read-only: the registry is not written here.
 */
export async function isSessionClosed(
  record: SessionRecord,
  terminals: Terminals,
): Promise<boolean> {
  if (record.closedAt !== undefined) {
    return true;
  }
  if (record.backend !== "hc") {
    return false;
  }
  if (record.terminal === undefined) {
    return record.starting !== true;
  }
  const found = await terminals.get(record.terminal);
  if ("error" in found) {
    return found.error.kind === "not-found";
  }
  return found.state === "finished";
}
