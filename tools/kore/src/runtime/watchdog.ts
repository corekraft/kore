export type Signal = "SIGTERM" | "SIGKILL";

export interface WatchdogOptions {
  timeoutMs: number;
  graceMs: number;
  send: (signal: Signal) => void;
  settled: () => void;
}

export class Watchdog {
  private expired = false;
  private exited = false;
  private graceOver = false;
  private killedChild = false;
  private timer: NodeJS.Timeout | undefined;
  private graceTimer: NodeJS.Timeout | undefined;

  constructor(private readonly options: WatchdogOptions) {
    if (options.timeoutMs > 0) {
      this.timer = setTimeout(() => this.expire(), options.timeoutMs);
    }
  }

  get timeoutMs(): number {
    return this.options.timeoutMs;
  }
  timedOut(): boolean {
    return this.expired;
  }
  escalated(): boolean {
    return this.killedChild;
  }

  noteExit(): void {
    this.exited = true;
    this.settleIfDone();
  }

  clear(): void {
    clearTimeout(this.timer);
    if (!this.expired) {
      clearTimeout(this.graceTimer);
    }
  }

  private expire(): void {
    this.expired = true;
    this.options.send("SIGTERM");
    this.graceTimer = setTimeout(() => {
      this.graceOver = true;
      this.killedChild = !this.exited;
      this.options.send("SIGKILL");
      this.settleIfDone();
    }, this.options.graceMs);
  }

  private settleIfDone(): void {
    if (this.expired && this.exited && this.graceOver) {
      this.options.settled();
    }
  }
}
