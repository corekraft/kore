import type { Clock } from "../runtime/index.js";
import type { Terminal, TerminalError, Terminals } from "../terminal/index.js";
import { hcMessage } from "./backend.js";
import type { SessionRecord, SessionRegistry } from "./registry.js";

/**
 * What endOnHc did with the session's terminal: "ended" when the pane is ended or was already gone, "left" when this
 * process did not spawn its live terminal, or the refusal when hc failed with anything else.
 */
export type EndOutcome = "ended" | "left" | { error: string };

/** Refuses a terminal call hc failed with anything but not-found: the session's name, and hc's message. */
function refused(name: string, error: TerminalError): { error: string } {
  return {
    error: `The terminal for ${name} was not ended: ${hcMessage(error)}`,
  };
}

/**
 * Why this process may not end the target terminal, or undefined when it spawned it: its parent must be this
 * process's own terminal, which is unset outside hc, so nothing is its child then.
 */
function notOurs(
  terminals: Terminals,
  name: string,
  target: Terminal,
): string | undefined {
  const self = terminals.self();
  if (self === undefined) {
    return `Session ${name} runs on terminal ${target.id}, but this process is not inside an hc terminal (HC_TERMINAL_ID is unset), so terminal ${target.id} was left alone.`;
  }
  if (target.parent !== self) {
    return `Session ${name} runs on terminal ${target.id}, whose parent is ${target.parent ?? "none"}, not ${self}, so terminal ${target.id} was left alone.`;
  }
  return undefined;
}

/** Kills the terminal when it is live. Not-found from the kill counts as done; any other failure is refused. */
async function killIfLive(
  terminals: Terminals,
  name: string,
  target: Terminal,
): Promise<{ error: string } | undefined> {
  if (target.state !== "live") {
    return undefined;
  }
  const killed = await terminals.kill(target.id);
  if ("error" in killed && killed.error.kind !== "not-found") {
    return refused(name, killed);
  }
  return undefined;
}

/**
 * Ends a session's hc terminal, as the orchestrator ends its own pane: reads the record by name, kills the terminal when it is
 * live, then removes it. A session with no record or no terminal, and a terminal hc no longer has (not-found from
 * any call), is already ended. A terminal this process did not spawn (its parent is not its own terminal, or it has
 * none) is left alone, with one stderr line, and reports "left": its terminal is still live, so the caller must not
 * treat the pane as ended. It writes no ledger event and no record: the caller's own event records the outcome.
 * Returns "ended" once the pane is ended or already gone, "left" for a pane this process did not spawn, and the
 * refusal when hc fails with anything else.
 */
export async function endOnHc(
  terminals: Terminals,
  registry: Pick<SessionRegistry, "read">,
  name: string,
  stderr: (text: string) => void,
): Promise<EndOutcome> {
  const record = await registry.read(name);
  if (record?.terminal === undefined) {
    return "ended";
  }
  const id = record.terminal;
  const target = await terminals.get(id);
  if ("error" in target) {
    return target.error.kind === "not-found" ? "ended" : refused(name, target);
  }
  const foreign = notOurs(terminals, name, target);
  if (foreign !== undefined) {
    stderr(`${foreign}\n`);
    return "left";
  }
  const killing = await killIfLive(terminals, name, target);
  if (killing !== undefined) {
    return killing;
  }
  const removed = await terminals.remove(id);
  return "error" in removed && removed.error.kind !== "not-found"
    ? refused(name, removed)
    : "ended";
}

/**
 * Marks a session's record closed once endOnHc has ended its pane (#2787): stamps closedAt on the stored record and
 * keeps every other field. It is not called for a pane endOnHc left alone ("left"), so that record stays open.
 * Reading the pane as closed is what stops a tick from acting on it again; a record already closed keeps its first
 * closedAt, and a session with no record is left as it is.
 */
export async function settleEnded(
  registry: Pick<SessionRegistry, "read" | "write">,
  clock: Clock,
  name: string,
): Promise<void> {
  const record: SessionRecord | undefined = await registry.read(name);
  if (record === undefined || record.closedAt !== undefined) {
    return;
  }
  await registry.write({ ...record, closedAt: clock.now().toISOString() });
}
