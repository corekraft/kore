import type { Clock } from "../runtime/index.js";
import type { Terminal, TerminalError, Terminals } from "../terminal/index.js";
import { hcMessage } from "./backend.js";
import type { SessionRecord, SessionRegistry } from "./registry.js";

export type EndOutcome = "ended" | "left" | { error: string };

function refused(name: string, error: TerminalError): { error: string } {
  return {
    error: `The terminal for ${name} was not ended: ${hcMessage(error)}`,
  };
}

export function notOurs(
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

export async function killIfLive(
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
