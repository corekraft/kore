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

export type TerminalPorts = Pick<
  Terminals,
  "self" | "list" | "kill" | "remove" | "send" | "wait"
>;

export interface PaneFailure {
  pane: PaneRef;
  cause: string;
}

export const WINDOW_GRACE_MS = 300_000;

export const WINDOW_NOTICE =
  "The host reboots in the scheduled window. Finish your work and report now with harness session report; this pane is stopped when the grace period of five minutes ends.";

export interface StopPorts {
  terminals: TerminalPorts;
  store: PaneStore;
  now: () => string;
  consent: boolean;
  window?: boolean;
}

export type StopOutcome =
  | { refused: string }
  | {
      stopped: PaneRef[];
      kept: PaneRef[];
      failed?: PaneFailure;
      notified?: PaneRef[];
      finished?: PaneRef[];
    };

export interface RestartPorts {
  store: PaneStore;
  relaunch: (pane: PaneRef, parent: string | undefined) => Promise<Relaunched>;
  rebind: (name: string, terminal: string) => Promise<void>;
}

export type RestartOutcome =
  | { refused: string }
  | {
      started: PaneRef[];
      manual: PaneRef[];
      unparented: PaneFailure[];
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
    ...(terminal.parent === undefined ? {} : { parent: terminal.parent }),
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
    return {
      refused: `cannot list the agent panes: ${causeOf(listed)}. Check that hc runs and lists its terminals (hc ls --all), then rerun harness panes stop.`,
    };
  }
  const self = ports.terminals.self();
  const live = listed.flatMap((terminal) => {
    const pane = paneOf(terminal);
    return pane === undefined ? [] : [pane];
  });
  const kept = live.filter((pane) => pane.terminal === self);
  const others = live.filter((pane) => pane.terminal !== self);
  if (ports.window === true) {
    return stopInWindow(ports, carried, self, kept, others);
  }
  const own = others.filter(
    (pane) => self !== undefined && pane.parent === self,
  );
  const foreign = others.filter((pane) => !own.includes(pane));
  if (foreign.length > 0) {
    return { refused: foreignMessage(foreign) };
  }
  if (own.length > 0 && !ports.consent) {
    return { refused: consentMessage(own) };
  }
  return { ...(await stopEach(ports, carried, own)), kept };
}

function foreignMessage(panes: PaneRef[]): string {
  const names = panes.map((pane) => `${pane.name} (${pane.terminal})`);
  return `stop would stop ${names.join(", ")}, which this session did not create; nothing was stopped. Outside the scheduled window a session closes only the panes it created. The scheduled window stops every live pane: run harness panes stop --window in the window`;
}

async function stopInWindow(
  ports: StopPorts,
  carried: PaneRef[],
  self: string | undefined,
  kept: PaneRef[],
  others: PaneRef[],
): Promise<StopOutcome> {
  const notified: PaneRef[] = [];
  for (const pane of others) {
    const sent = await ports.terminals.send(pane.terminal, WINDOW_NOTICE);
    if ("error" in sent) {
      return {
        stopped: [],
        kept,
        notified,
        finished: [],
        failed: { pane, cause: `cannot send the notice: ${causeOf(sent)}` },
      };
    }
    notified.push(pane);
  }
  const deadline = Date.parse(ports.now()) + WINDOW_GRACE_MS;
  for (const pane of others) {
    const remaining = deadline - Date.parse(ports.now());
    if (remaining > 0) {
      await ports.terminals.wait({ terminal: pane.terminal }, remaining);
    }
  }
  const listed = await ports.terminals.list();
  if ("error" in listed) {
    return {
      refused: `cannot list the agent panes after the grace period: ${causeOf(listed)}. The notice was sent and nothing was stopped; check that hc runs (hc ls --all), then rerun harness panes stop --window.`,
    };
  }
  const stillLive = listed.flatMap((terminal) => {
    const pane = paneOf(terminal);
    return pane !== undefined &&
      pane.terminal !== self &&
      others.some((other) => other.terminal === pane.terminal)
      ? [pane]
      : [];
  });
  const finished = others.filter(
    (pane) => !stillLive.some((live) => live.terminal === pane.terminal),
  );
  return {
    ...(await stopEach(ports, carried, stillLive)),
    kept,
    notified,
    finished,
  };
}

async function stopEach(
  ports: StopPorts,
  carried: PaneRef[],
  panes: PaneRef[],
): Promise<{ stopped: PaneRef[]; failed?: PaneFailure }> {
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
      return {
        stopped,
        failed: {
          pane,
          cause: `${causeOf(removed)}; the pane is killed and recorded, so remove its terminal with hc rm ${pane.terminal}, then rerun harness panes restart`,
        },
      };
    }
  }
  return { stopped };
}

interface Progress {
  started: PaneRef[];
  manual: PaneRef[];
  unparented: PaneFailure[];
  remaining: PaneRef[];
  failed?: PaneFailure;
}

function repoint(panes: PaneRef[], from: string, to: string): PaneRef[] {
  return panes.map((item) =>
    item.parent === from ? { ...item, parent: to } : item,
  );
}

function parentOf(
  pane: PaneRef,
  moved: Map<string, string>,
): string | undefined {
  return pane.parent === undefined
    ? undefined
    : (moved.get(pane.parent) ?? pane.parent);
}

async function startEach(
  ports: RestartPorts,
  record: StopRecord,
): Promise<Progress> {
  const progress: Progress = {
    started: [],
    manual: [],
    unparented: [],
    remaining: record.panes,
  };
  const moved = new Map<string, string>();
  for (const pane of record.panes) {
    if (!("argv" in pane.launch)) {
      progress.manual.push(pane);
      continue;
    }
    const outcome = await ports.relaunch(pane, parentOf(pane, moved));
    if (!outcome.ok) {
      return { ...progress, failed: { pane, cause: outcome.cause } };
    }
    moved.set(pane.terminal, outcome.terminal);
    await ports.rebind(pane.name, outcome.terminal);
    progress.started.push(pane);
    if (outcome.unparented !== undefined) {
      progress.unparented.push({ pane, cause: outcome.unparented });
    }
    progress.remaining = repoint(
      progress.remaining.filter((item) => item.name !== pane.name),
      pane.terminal,
      outcome.terminal,
    );
    await settle(ports.store, record, progress.remaining);
  }
  return progress;
}

export async function restartPanes(
  ports: RestartPorts,
): Promise<RestartOutcome> {
  const read = await ports.store.read();
  if (read.state === "unreadable") {
    return { refused: read.error };
  }
  if (read.state === "absent") {
    return { started: [], manual: [], unparented: [], remaining: [] };
  }
  const { record } = read;
  const progress = await startEach(ports, record);
  if (progress.started.length === 0) {
    await settle(ports.store, record, progress.remaining);
  }
  return progress;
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
