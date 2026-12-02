import type { BoundName, PassBounds, PassGate } from "./tick-bounds.js";

export class Starts {
  private started = 0;

  constructor(
    private readonly bounds: PassBounds,
    private readonly gate: PassGate,
  ) {}

  async held(issue: number): Promise<BoundName | undefined> {
    const bound: BoundName | undefined =
      this.bounds.hold ??
      (this.bounds.saver && this.started >= 1 ? "saver" : undefined);
    if (bound !== undefined) {
      await this.gate.record(issue, bound);
    }
    return bound;
  }

  record(issue: number, bound: BoundName): Promise<void> {
    return this.gate.record(issue, bound);
  }

  taken(): void {
    this.started += 1;
  }

  async admit(issue: number): Promise<BoundName | undefined> {
    const bound = await this.held(issue);
    if (bound === undefined) {
      this.taken();
    }
    return bound;
  }
}
