import type { Terminal, TerminalError, Terminals } from "../terminal/index.js";
import {
  causeOf,
  labelsOf,
  launchOf,
  type Relaunched,
} from "./panes-launch.js";
import {
  STOP_RECORD_VERSION,
  type PaneRef,
  type PaneStore,
  type StopRecord,
} from "./panes-record.js";

export type TerminalPorts = Pick<Terminals, "list" | "kill" | "remove">;

export interface PaneFailure {
  pane: PaneRef;
  cause: string;
}

export interface StopPorts {
  terminals: TerminalPorts;
  store: PaneStore;
  now: () => string;
  consent: boolean;
}

export type StopOutcome =
  { refused: string } | { stopped: PaneRef[]; failed?: PaneFailure };

export interface RestartPorts {
  store: PaneStore;
  relaunch: (pane: PaneRef) => Promise<Relaunched>;
}

export type RestartOutcome =
  | { refused: string }
  | {
      started: PaneRef[];
      manual: PaneRef[];
      failed?: PaneFailure;
      remaining: PaneRef[];
    };

const SESSION_LABEL = "kore-session";

function isNotFound(error: TerminalError): boolean {
  return error.error.kind === "not-found";
}

function paneOf(terminal: Terminal): PaneRef | undefined {
  const name = terminal.labels[SESSION_LABEL];
  if (terminal.state !== "live" || name === undefined) {
    return undefined;
  }
  return {
    terminal: terminal.id,
    name,
    cwd: terminal.cwd,
    labels: labelsOf(terminal.labels),
    launch: launchOf(terminal.argv),
  };
}

function consentMessage(panes: PaneRef[]): string {
  const names = panes.map((pane) => `${pane.name} (${pane.terminal})`);
  return `stop would stop ${names.join(", ")}; nothing was stopped. Rerun with --yes to stop them`;
}

async function saveRecord(
  store: PaneStore,
  now: () => string,
  panes: PaneRef[],
): Promise<void> {
  if (panes.length === 0) {
    await store.clear();
    return;
  }
  await store.write({ version: STOP_RECORD_VERSION, stoppedAt: now(), panes });
}

export async function stopPanes(ports: StopPorts): Promise<StopOutcome> {
  const read = await ports.store.read();
  if (read.state === "unreadable") {
    return { refused: read.error };
  }
  const carried = read.state === "read" ? read.record.panes : [];
  const listed = await ports.terminals.list();
  if ("error" in listed) {
    return { refused: `cannot list the agent panes: ${causeOf(listed)}` };
  }
  const panes = listed.flatMap((terminal) => {
    const pane = paneOf(terminal);
    return pane === undefined ? [] : [pane];
  });
  if (panes.length > 0 && !ports.consent) {
    return { refused: consentMessage(panes) };
  }
  return stopEach(ports, carried, panes);
}

async function stopEach(
  ports: StopPorts,
  carried: PaneRef[],
  panes: PaneRef[],
): Promise<StopOutcome> {
  const stopped: PaneRef[] = [];
  let record = carried;
  for (const pane of panes) {
    const before = record;
    record = [...record.filter((other) => other.name !== pane.name), pane];
    await saveRecord(ports.store, ports.now, record);
    const killed = await ports.terminals.kill(pane.terminal);
    if ("error" in killed && !isNotFound(killed)) {
      await saveRecord(ports.store, ports.now, before);
      return { stopped, failed: { pane, cause: causeOf(killed) } };
    }
    stopped.push(pane);
    const removed = await ports.terminals.remove(pane.terminal);
    if ("error" in removed && !isNotFound(removed)) {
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
    return { started: [], manual: [], remaining: [] };
  }
  const { record } = read;
  const started: PaneRef[] = [];
  const manual: PaneRef[] = [];
  let failed: PaneFailure | undefined;
  const notStarted = () =>
    record.panes.filter((pane) => !started.includes(pane));
  for (const pane of record.panes) {
    if (!("argv" in pane.launch)) {
      manual.push(pane);
      continue;
    }
    const outcome = await ports.relaunch(pane);
    if (!outcome.ok) {
      failed = { pane, cause: outcome.cause };
      break;
    }
    started.push(pane);
    await settle(ports.store, record, notStarted());
  }
  const remaining = notStarted();
  if (started.length === 0) {
    await settle(ports.store, record, remaining);
  }
  return {
    started,
    manual,
    remaining,
    ...(failed === undefined ? {} : { failed }),
  };
}

async function settle(
  store: PaneStore,
  record: StopRecord,
  remaining: PaneRef[],
): Promise<void> {
  if (remaining.length === 0) {
    await store.clear();
    return;
  }
  await store.write({ ...record, panes: remaining });
}
