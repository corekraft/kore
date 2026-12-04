import type { Ledger } from "../ledger/index.js";
import { HarnessCliError } from "./harness-cli.js";

export const LOOP_PROOF_KIND = "tick.live-proof";

const IDEA = "#3277";

export type LoopProofMark = "started" | "landing" | "recorded" | "landed";

export class LoopProofLedger {
  constructor(
    private readonly ledger: Pick<Ledger, "list" | "record">,
    private readonly now: () => string,
  ) {}

  async runs(): Promise<Map<string, string>> {
    const runs = new Map<string, string>();
    for (const label of await this.labels()) {
      const [mark, flag, day] = label.split(":");
      if (mark === "started" && flag !== undefined && day !== undefined) {
        const known = runs.get(flag) ?? "";
        runs.set(flag, day > known ? day : known);
      }
    }
    return runs;
  }

  async marked(
    mark: LoopProofMark,
    flag: string,
    day: string,
  ): Promise<boolean> {
    return (await this.labels()).includes(`${mark}:${flag}:${day}`);
  }

  async mark(mark: LoopProofMark, flag: string, day: string): Promise<void> {
    const written = await this.ledger.record({
      source: "claude",
      kind: LOOP_PROOF_KIND,
      occurredAt: this.now(),
      idea: IDEA,
      label: `${mark}:${flag}:${day}`,
    });
    if (!written.ok) {
      throw new HarnessCliError(
        `The ${LOOP_PROOF_KIND} event was rejected: ${written.message}. Fix the ledger, then rerun orchestrate tick.`,
      );
    }
  }

  private async labels(): Promise<string[]> {
    const { events } = await this.ledger.list({ kind: LOOP_PROOF_KIND });
    return events.map((event) => event.label ?? "");
  }
}
