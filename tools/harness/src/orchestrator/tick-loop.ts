import type { RunResult } from "../runtime/index.js";

export const TICK_LOOP_INTERVAL_MS = 60 * 1000;

export interface LoopPorts {
  flagOn(): Promise<boolean>;
  update?(): Promise<void>;
  updateFailed(error: unknown): void;
  ensureWatch?(): Promise<void>;
  heartbeat(): Promise<void>;
  stopped(): Promise<void>;
  pass(): Promise<RunResult>;
  report(result: RunResult): void;
  sleep(ms: number): Promise<void>;
}

export type LoopResult =
  { status: "limit"; passes: number } | { status: "flag-off"; passes: number };

export class TickLoop {
  constructor(
    private readonly ports: LoopPorts,
    private readonly intervalMs: number = TICK_LOOP_INTERVAL_MS,
  ) {}

  async run(maxPasses: number = Number.POSITIVE_INFINITY): Promise<LoopResult> {
    let passes = 0;
    let started = false;
    try {
      while (passes < maxPasses) {
        if (!(await this.ports.flagOn())) {
          return { status: "flag-off", passes };
        }
        try {
          await this.ports.update?.();
        } catch (error) {
          this.ports.updateFailed(error);
        }
        await this.ports.ensureWatch?.();
        await this.ports.heartbeat();
        started = true;
        const result = await this.ports.pass();
        this.ports.report(result);
        passes += 1;
        if (passes < maxPasses) {
          await this.ports.sleep(this.intervalMs);
        }
      }
      return { status: "limit", passes };
    } finally {
      if (started) {
        await this.ports.stopped();
      }
    }
  }
}
