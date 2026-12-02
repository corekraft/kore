import type { Signal } from "./watchdog.js";

export class LiveGroups {
  private readonly pids = new Set<number>();
  add(pid: number): void {
    this.pids.add(pid);
  }
  delete(pid: number): void {
    this.pids.delete(pid);
  }
  [Symbol.iterator](): IterableIterator<number> {
    return [...this.pids][Symbol.iterator]();
  }
}

export function killGroup(pid: number, signal: Signal): void {
  try {
    process.kill(-pid, signal);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") {
      throw error;
    }
  }
}

interface ProcessLike {
  once(event: string, listener: () => void): unknown;
  listenerCount(event: string): number;
  exit(code: number): unknown;
}

const signalExitCodes = [
  ["SIGINT", 130],
  ["SIGTERM", 143],
] as const;

export function installSignalReaper(
  proc: ProcessLike,
  groups: LiveGroups,
  send: (pid: number, signal: Signal) => void,
): void {
  for (const [signal, code] of signalExitCodes) {
    proc.once(signal, () => {
      for (const pid of groups) {
        send(pid, "SIGTERM");
      }
      if (proc.listenerCount(signal) === 0) {
        proc.exit(code);
      }
    });
  }
  proc.once("exit", () => {
    for (const pid of groups) {
      send(pid, "SIGKILL");
    }
  });
}

export const liveGroups = new LiveGroups();
installSignalReaper(process, liveGroups, killGroup);
