import type { Terminal, Terminals } from "../terminal/index.js";
import type { PaneStore, ReadStop, StopRecord } from "./panes-record.js";

export type TerminalPorts = Pick<
  Terminals,
  "self" | "list" | "kill" | "remove"
>;

export const STOPPED_AT = "2026-12-03T02:00:00.000Z";

export const clock = () => STOPPED_AT;

export const SESSION_ARGV = [
  "node",
  "harness.mjs",
  "session",
  "exec",
  "--role",
  "issue",
];

export function agentPane(
  id: string,
  name: string,
  argv: string[] = SESSION_ARGV,
): Terminal {
  return {
    id,
    state: "live",
    status: "idle",
    labels: { "kore-session": name },
    cwd: `/repo/.claude/worktrees/${name}`,
    argv,
  };
}

export function fakeTerminals(
  rows: Terminal[],
  failing: {
    kill?: string;
    killMissing?: string;
    remove?: string;
    list?: boolean;
  } = {},
  log: string[] = [],
  self?: string,
) {
  const killed: string[] = [];
  const removed: string[] = [];
  const ports: TerminalPorts = {
    self: () => self,
    list: () =>
      failing.list === true
        ? Promise.resolve({
            error: {
              kind: "unavailable",
              message: "hc is not running",
            },
          })
        : Promise.resolve(rows),
    kill: (id) => {
      log.push(`kill:${id}`);
      if (id === failing.kill) {
        return Promise.resolve({
          error: { kind: "unavailable", message: `hc refused to kill ${id}` },
        });
      }
      if (id === failing.killMissing) {
        return Promise.resolve({
          error: { kind: "not-found", message: `no terminal ${id}` },
        });
      }
      killed.push(id);
      return Promise.resolve({ id });
    },
    remove: (id) => {
      log.push(`remove:${id}`);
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

export function memoryStore(
  initial: ReadStop = { state: "absent" },
  log: string[] = [],
) {
  let current: ReadStop = initial;
  const writes: StopRecord[] = [];
  let clears = 0;
  const store: PaneStore = {
    read: () => Promise.resolve(current),
    write: (record) => {
      log.push(`write:${record.panes.length}`);
      writes.push(record);
      current = { state: "read", record };
      return Promise.resolve();
    },
    clear: () => {
      log.push("clear");
      clears += 1;
      current = { state: "absent" };
      return Promise.resolve();
    },
  };
  return {
    store,
    writes,
    clears: () => clears,
    current: () => current,
  };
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
      launch: { argv: SESSION_ARGV },
    })),
  };
}
