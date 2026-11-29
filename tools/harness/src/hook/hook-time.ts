// The hook.time event: one per hook run, with the CPU the run used, so `flow hooks` can report what hooks cost a host (#2354).
import type { CliDeps } from "../runtime/index.js";
import { recordEvent, type EventCall } from "./ledger-event.js";

/** A hook's name in the ledger: its name, and its operand after a colon when it has one. */
export function hookTimeName(
  name: string,
  operand: string | undefined,
): string {
  return operand === undefined ? name : `${name}:${operand}`;
}

/** The host's stdin payload as the call the ledger reads its session from; none when the host sent no object. */
const callOf = (payload: unknown): EventCall =>
  typeof payload === "object" && payload !== null ? (payload as EventCall) : {};

/**
 * Records the CPU one hook run used. Best effort, like every hook event: recordEvent swallows a
 * failed write, so the hook's verdict never depends on it.
 */
export async function recordHookTime(
  deps: CliDeps,
  name: string,
  operand: string | undefined,
  payload: unknown,
  cpuMs: number,
): Promise<void> {
  await recordEvent(deps, "hook.time", callOf(payload), undefined, {
    hook: hookTimeName(name, operand),
    cpuMs: Math.round(cpuMs * 10) / 10,
  });
}
