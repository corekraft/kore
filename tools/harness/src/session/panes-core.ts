import type { Terminal, TerminalError, Terminals } from "../terminal/index.js";
import {
  STOP_RECORD_VERSION,
  type PaneRef,
  type PaneStore,
} from "./panes-record.js";

export type TerminalPorts = Pick<Terminals, "list" | "kill" | "remove">;

export interface StopFailure {
  pane: PaneRef;
  cause: string;
}

export interface StopPorts {
  terminals: TerminalPorts;
  store: PaneStore;
  now: () => string;
}

export type StopOutcome =
  { refused: string } | { stopped: PaneRef[]; failed?: StopFailure };

export type Relaunched = { ok: true } | { ok: false; cause: string };

export interface RestartPorts {
  store: PaneStore;
  relaunch: (pane: PaneRef) => Promise<Relaunched>;
}

export type RestartOutcome =
  | { refused: string }
  | { started: PaneRef[]; failed?: StopFailure; remaining: PaneRef[] };

const SESSION_LABEL = "kore-session";

function causeOf(error: TerminalError): string {
  const { message, hint } = error.error;
  return hint === undefined ? message : `${message} (${hint})`;
}

function paneOf(terminal: Terminal): PaneRef[] {
  const name = terminal.labels[SESSION_LABEL];
  return terminal.state === "live" && name !== undefined
    ? [
        {
          terminal: terminal.id,
          name,
          cwd: terminal.cwd,
          labels: terminal.labels,
        },
      ]
    : [];
}

export async function stopPanes(ports: StopPorts): Promise<StopOutcome> {
  const read = await ports.store.read();
  if (read.state === "unreadable") {
    return { refused: read.error };
  }
  if (read.state === "read") {
    return {
      refused: `a stop record from ${read.record.stoppedAt} still lists ${read.record.panes.length} agent panes that were not restarted; run harness panes restart before stopping again`,
    };
  }
  const listed = await ports.terminals.list();
  if ("error" in listed) {
    return { refused: `cannot list the agent panes: ${causeOf(listed)}` };
  }
  const stopped: PaneRef[] = [];
  for (const pane of listed.flatMap(paneOf)) {
    const killed = await ports.terminals.kill(pane.terminal);
    if ("error" in killed) {
      return { stopped, failed: { pane, cause: causeOf(killed) } };
    }
    stopped.push(pane);
    await ports.store.write({
      version: STOP_RECORD_VERSION,
      stoppedAt: ports.now(),
      panes: [...stopped],
    });
    const removed = await ports.terminals.remove(pane.terminal);
    if ("error" in removed) {
      return { stopped, failed: { pane, cause: causeOf(removed) } };
    }
  }
  return { stopped };
}

export async function restartPanes(
  ports: RestartPorts,
): Promise<RestartOutcome> {
  const read = await ports.store.read();
  if (read.state === "unreadable") {
    return { refused: read.error };
  }
  if (read.state === "absent") {
    return { started: [], remaining: [] };
  }
  const { record } = read;
  const started: PaneRef[] = [];
  for (const [index, pane] of record.panes.entries()) {
    const outcome = await ports.relaunch(pane);
    if (!outcome.ok) {
      const remaining = record.panes.slice(index);
      await ports.store.write({ ...record, panes: remaining });
      return { started, failed: { pane, cause: outcome.cause }, remaining };
    }
    started.push(pane);
  }
  await ports.store.clear();
  return { started, remaining: [] };
}
