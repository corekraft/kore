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

export function terminalsFor(
  deps: Pick<CliDeps, "runner" | "env">,
  lines: LineStream = new ProcessLineStream(),
): Terminals {
  return new HcTerminals({ runner: deps.runner, env: deps.env, lines });
}

export function hcMessage(error: TerminalError): string {
  const { message, hint } = error.error;
  return hint === undefined ? message : `${message} (${hint})`;
}
