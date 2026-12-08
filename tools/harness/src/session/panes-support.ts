import type { Terminal, Terminals } from "../terminal/index.js";
import type { PaneStore, ReadStop, StopRecord } from "./panes-record.js";

export type TerminalPorts = Pick<
  Terminals,
  "self" | "list" | "kill" | "remove" | "send" | "wait"
>;

export const STOPPED_AT = "2026-12-03T02:00:00.000Z";

export const clock = () => STOPPED_AT;

export const WINDOW_CLOCK = "2026-12-06T03:00:00.000Z";

export const windowClock = () => WINDOW_CLOCK;

export const openWindow = () =>
  Promise.resolve({ window: { weekday: "sunday", hourUtc: 3 } });

export const SESSION_ARGV = [
  "node",
  "harness.mjs",
  "session",
  "exec",
  "--role",
  "issue",
];

export const OWNER = "t0";

export function agentPane(
  id: string,
  name: string,
  argv: string[] = SESSION_ARGV,
  parent: string | undefined = OWNER,
): Terminal {
  return {
    id,
    state: "live",
    status: "idle",
    labels: { "kore-session": name },
    cwd: `/repo/.claude/worktrees/${name}`,
    argv,
    ...(parent === undefined ? {} : { parent }),
  };
}

interface FailingFake {
  kill?: string;
  killMissing?: string;
  remove?: string;
  list?: boolean;
  send?: string;
  finishing?: string[];
}

function windowPorts(
  failing: FailingFake,
  log: string[],
  rows: Terminal[],
  record: {
    sent: { id: string; text: string }[];
    waits: { id: string; timeoutMs: number }[];
    finished: Set<string>;
  },
): Pick<TerminalPorts, "send" | "wait"> {
  return {
    send: (id, text) => {
      log.push(`send:${id}`);
      if (id === failing.send) {
        return Promise.resolve({
          error: {
            kind: "unavailable",
            message: `hc refused to send to ${id}`,
          },
        });
      }
      record.sent.push({ id, text });
      return Promise.resolve({ id });
    },
    wait: (target, timeoutMs) => {
      const id = "terminal" in target ? target.terminal : "";
      log.push(`wait:${id}`);
      record.waits.push({ id, timeoutMs });
      if (failing.finishing?.includes(id) === true) {
        record.finished.add(id);
        return Promise.resolve({
          finished: rows
            .filter((row) => row.id === id)
            .map((row) => ({ ...row, state: "finished" as const })),
        });
      }
      return Promise.resolve({
        error: { kind: "timeout", message: "no finish before the deadline" },
      });
    },
  };
}

function stopPorts(
  failing: FailingFake,
  log: string[],
  killed: string[],
  removed: string[],
): Pick<TerminalPorts, "kill" | "remove"> {
  return {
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
}

export function fakeTerminals(
  rows: Terminal[],
  failing: FailingFake = {},
  log: string[] = [],
  self: string | undefined = OWNER,
) {
  const killed: string[] = [];
  const removed: string[] = [];
  const sent: { id: string; text: string }[] = [];
  const waits: { id: string; timeoutMs: number }[] = [];
  const finished = new Set<string>();
  const current = (): Terminal[] =>
    rows.map((row) =>
      finished.has(row.id) ? { ...row, state: "finished" as const } : row,
    );
  const ports: TerminalPorts = {
    ...windowPorts(failing, log, rows, { sent, waits, finished }),
    ...stopPorts(failing, log, killed, removed),
    self: () => self,
    list: () =>
      failing.list === true
        ? Promise.resolve({
            error: {
              kind: "unavailable",
              message: "hc is not running",
            },
          })
        : Promise.resolve(current()),
  };
  return { ports, killed, removed, sent, waits };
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
