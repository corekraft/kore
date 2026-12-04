import { vi } from "vitest";
import { stopPanes, type RestartPorts } from "./panes-core.js";
import {
  STOP_RECORD_VERSION,
  type PaneRef,
  type ReadStop,
} from "./panes-record.js";
import {
  SESSION_ARGV,
  STOPPED_AT,
  clock,
  fakeTerminals,
  memoryStore,
} from "./panes-support.js";

export type Store = ReturnType<typeof memoryStore>;
export type Terminals = ReturnType<typeof fakeTerminals>;

export function paneOf(
  name: string,
  terminal: string,
  extra: Partial<PaneRef> = {},
): PaneRef {
  return {
    terminal,
    name,
    cwd: `/repo/.claude/worktrees/${name}`,
    labels: { "kore-session": name },
    launch: { argv: SESSION_ARGV },
    ...extra,
  };
}

export function readOf(...panes: PaneRef[]): ReadStop {
  return {
    state: "read",
    record: { version: STOP_RECORD_VERSION, stoppedAt: STOPPED_AT, panes },
  };
}

export function stopWith(terminals: Terminals, memory: Store, consent = true) {
  return stopPanes({
    terminals: terminals.ports,
    store: memory.store,
    now: clock,
    consent,
  });
}

export function restartWith(
  store: Store["store"],
  relaunch = vi.fn<RestartPorts["relaunch"]>(),
) {
  const rebind = vi.fn<RestartPorts["rebind"]>().mockResolvedValue(undefined);
  return { ports: { store, relaunch, rebind }, relaunch, rebind };
}
