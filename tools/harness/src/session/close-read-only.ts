import { READ_ONLY_ROLES, REPORTING_ROLES } from "../roles/index.js";
import type { Terminal } from "../terminal/index.js";
import type { SessionRecord } from "./registry.js";

/**
 * True when the role never writes a file: the guard's read-only roles and the judge. Only the writer changes files.
 * The lists are read on each call, not at load, because the hook domain imports the session domain back.
 */
export function writesNoFile(role: string): boolean {
  return READ_ONLY_ROLES.includes(role) || REPORTING_ROLES.includes(role);
}

/**
 * True when a pane of a role that writes no file has ended its turn, which hc shows as its terminal's status done.
 * Such a pane can file no session report, so close may settle it without a recorded result.
 */
export function endedItsTurn(
  record: Pick<SessionRecord, "role">,
  terminal: Terminal,
): boolean {
  return writesNoFile(record.role) && terminal.status === "done";
}
