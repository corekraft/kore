import { EventEmitter } from "node:events";
import { vi, type Mock } from "vitest";
import type { Signal } from "./watchdog.js";

export interface WatchdogSettings {
  timeoutMs: number;
  graceMs: number;
  send: (signal: Signal) => void;
  settled: () => void;
}

export class FakeWatchdog {
  static readonly created: FakeWatchdog[] = [];
  expired = false;
  killed = false;
  exits = 0;
  clears = 0;

  constructor(readonly options: WatchdogSettings) {
    FakeWatchdog.created.push(this);
  }
  static reset(): void {
    FakeWatchdog.created.length = 0;
  }
  get timeoutMs(): number {
    return this.options.timeoutMs;
  }
  timedOut(): boolean {
    return this.expired;
  }
  escalated(): boolean {
    return this.killed;
  }
  noteExit(): void {
    this.exits += 1;
  }
  clear(): void {
    this.clears += 1;
  }
}

export function lastWatchdog(): FakeWatchdog {
  const dog = FakeWatchdog.created.at(-1);
  if (dog === undefined) {
    throw new Error("no watchdog was created");
  }
  return dog;
}

export class FakeChild extends EventEmitter {
  readonly pid: number = 4242;
  readonly stdout: EventEmitter & { destroy: Mock<() => void> } = Object.assign(
    new EventEmitter(),
    { destroy: vi.fn<() => void>() },
  );
  readonly stderr: EventEmitter & { destroy: Mock<() => void> } = Object.assign(
    new EventEmitter(),
    { destroy: vi.fn<() => void>() },
  );
  readonly stdin: { end: Mock<(input: string) => void> } = {
    end: vi.fn<(input: string) => void>(),
  };
  readonly kill: Mock<(signal: string) => void> =
    vi.fn<(signal: string) => void>();
}
