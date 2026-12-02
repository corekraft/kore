// Routes a session tool to its record's hc terminal. A record with no terminal id never reached hc (or was written
// before the flip), so it is refused with what is wrong and how to clear it, never sent anywhere else.
import {
  ProcessLineStream,
  type CliDeps,
  type LineStream,
} from "../runtime/index.js";
import {
  HcTerminals,
  type TerminalError,
  type Terminals,
} from "../terminal/index.js";
import type { SessionRecord } from "./registry.js";
import { STUCK_START_AGE_MS } from "./stuck-start.js";

export type Routed = { terminals: Terminals } | { error: string };

/**
 * Where a session tool sends work for a record: its hc terminals. A record with no terminal id is refused, and a
 * record whose start was lost before its terminal was recorded is refused. With stuckStartFrees (the
 * session-stuck-start-frees flag) on, the refusal names when its name frees itself (#2848); with it off, the refusal
 * says nothing clears the record and names another session name to spawn under.
 */
export function routeSession(
  record: SessionRecord,
  hc: Terminals,
  stuckStartFrees = false,
): Routed {
  if (record.terminal === undefined) {
    if (record.starting === true) {
      return {
        error: stuckStartFrees
          ? `Session ${record.name} never started a terminal, so it is blocked, not live: it was lost before its start was recorded. Check hc ls --label kore-session=${record.name}, and kill or remove any leftover terminal it lists (hc kill <t>, hc rm <t>). Its name frees once its record is ${STUCK_START_AGE_MS / 60_000} minutes old and no live hc terminal is labelled kore-session=${record.name}.`
          : `Session ${record.name} never started a terminal, so it is blocked, not live: it was lost before its start was recorded. Nothing clears its record while session-stuck-start-frees is off; spawn under another name.`,
      };
    }
    return {
      error: `Session ${record.name} has no terminal id, so it is not on hc and nothing can be sent to or read from it.${stuckStartFrees && record.backend === "hc" ? " On hc its name is free to spawn again." : " Its record stays open and nothing clears it; spawn under another name."}`,
    };
  }
  return { terminals: hc };
}

/** The one place a session tool gets its hc adapter: the hc CLI over the caller's runner and environment. */
export function terminalsFor(
  deps: Pick<CliDeps, "runner" | "env">,
  lines: LineStream = new ProcessLineStream(),
): Terminals {
  return new HcTerminals({ runner: deps.runner, env: deps.env, lines });
}

/** hc's message for an error: its message, with its hint in brackets when hc gives one. */
export function hcMessage(error: TerminalError): string {
  const { message, hint } = error.error;
  return hint === undefined ? message : `${message} (${hint})`;
}
