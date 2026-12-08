import type { PaneRef, PaneStore, StopRecord } from "./panes-record.js";
import type { Relaunched } from "./panes-launch.js";
import type { PaneFailure } from "./panes-core.js";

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
