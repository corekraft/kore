import type { Terminal, Terminals } from "../terminal/index.js";
import type { PaneStore, ReadStop, StopRecord } from "./panes-record.js";

export type TerminalPorts = Pick<Terminals, "list" | "kill" | "remove">;

export const STOPPED_AT = "2026-12-03T02:00:00.000Z";

export const clock = () => STOPPED_AT;

export function agentPane(id: string, name: string): Terminal {
  return {
    id,
    state: "live",
    status: "idle",
    labels: { "kore-session": name },
    cwd: `/repo/.claude/worktrees/${name}`,
  };
}

export function fakeTerminals(
  rows: Terminal[],
  failing: { kill?: string; remove?: string } = {},
) {
  const killed: string[] = [];
  const removed: string[] = [];
  const ports: TerminalPorts = {
    list: () => Promise.resolve(rows),
    kill: (id) => {
      if (id === failing.kill) {
        return Promise.resolve({
          error: { kind: "unavailable", message: `hc refused to kill ${id}` },
        });
      }
      killed.push(id);
      return Promise.resolve({ id });
    },
    remove: (id) => {
      if (id === failing.remove) {
        return Promise.resolve({
          error: {
            kind: "still-live",
            message: `hc kept ${id}`,
            hint: "kill it again",
          },
        });
      }
      removed.push(id);
      return Promise.resolve({ id });
    },
  };
  return { ports, killed, removed };
}

export function memoryStore(initial: ReadStop = { state: "absent" }) {
  let current: ReadStop = initial;
  const writes: StopRecord[] = [];
  let clears = 0;
  const store: PaneStore = {
    read: () => Promise.resolve(current),
    write: (record) => {
      writes.push(record);
      current = { state: "read", record };
      return Promise.resolve();
    },
    clear: () => {
      clears += 1;
      current = { state: "absent" };
      return Promise.resolve();
    },
  };
  return { store, writes, clears: () => clears };
}

export function recordOf(names: string[]): StopRecord {
  return {
    version: 1,
    stoppedAt: STOPPED_AT,
    panes: names.map((name, index) => ({
      terminal: `t${index + 1}`,
      name,
      cwd: `/repo/.claude/worktrees/${name}`,
      labels: { "kore-session": name },
    })),
  };
}
