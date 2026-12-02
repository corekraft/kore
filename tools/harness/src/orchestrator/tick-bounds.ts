import type { Power } from "../runtime/index.js";

export type HoldName = "load" | "live-run";

export type BoundName = HoldName | "saver" | "live-proof";

export interface PassBounds {
  saver: boolean;
  hold?: HoldName;
}

export interface BoundReaders {
  power(): Promise<Power>;
  overLoad(): boolean;
  leaseHeld(): Promise<boolean>;
}

export interface PassGate {
  read(): Promise<PassBounds>;
  record(issue: number, bound: BoundName): Promise<void>;
}

export const BOUND_LABELS: Record<BoundName, string> = {
  saver: "on battery: one pane starts per pass",
  load: "host load above KORE_SPAWN_MAX_LOAD, or unreadable",
  "live-run": "a live run holds the host lease, or it cannot be judged",
  "live-proof": "a live-proof pane is already running on the host",
};

export class TickBounds {
  constructor(private readonly readers: BoundReaders) {}

  async read(): Promise<PassBounds> {
    const power = await this.readers.power();
    return { saver: power !== "ac", ...(await this.hold()) };
  }

  private async hold(): Promise<{ hold?: HoldName }> {
    if (this.readers.overLoad()) {
      return { hold: "load" };
    }
    return (await this.readers.leaseHeld()) ? { hold: "live-run" } : {};
  }
}

export const OPEN_GATE: PassGate = {
  read: async () => ({ saver: false }),
  record: async () => undefined,
};
