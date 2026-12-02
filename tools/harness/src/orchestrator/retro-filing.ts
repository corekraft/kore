import { SAFETY_PATTERNS } from "../idea/index.js";
import {
  RETRO_CAP,
  checkBatch,
  contentOf,
  readProposals,
  type Proposal,
} from "./retro-proposals.js";

export interface FilingPorts {
  flagOn(): Promise<boolean>;
  metricNames(): Promise<string[]>;
  hash(text: string): string;
  file(
    slug: string,
    proposal: Proposal,
  ): Promise<{ created: boolean; number: string }>;
  recordFiled(number: string, key: string): Promise<void>;
  recordDropped(trigger: string, count: number): Promise<void>;
}

export type FilingResult =
  | { status: "flag-off" }
  | { status: "refused"; error: string }
  | { status: "filed"; filed: number; existing: number; dropped: number };

export class RetroFiling {
  constructor(private readonly ports: FilingPorts) {}

  async run(trigger: string, pane: string): Promise<FilingResult> {
    const { ports } = this;
    if (!(await ports.flagOn())) {
      return { status: "flag-off" };
    }
    const read = readProposals(pane);
    if (!read.ok) {
      return { status: "refused", error: read.error };
    }
    const checked = checkBatch(read.batch, await ports.metricNames(), [
      ...SAFETY_PATTERNS,
    ]);
    if (!checked.ok) {
      return { status: "refused", error: checked.error };
    }
    const kept = checked.proposals.slice(0, RETRO_CAP);
    const dropped = checked.proposals.length - kept.length;
    let filed = 0;
    for (const proposal of kept) {
      const key = `${trigger}-${ports.hash(contentOf(proposal))}`;
      const result = await ports.file(key, proposal);
      if (result.created) {
        await ports.recordFiled(result.number, key);
        filed += 1;
      }
    }
    if (dropped > 0) {
      await ports.recordDropped(trigger, dropped);
    }
    return { status: "filed", filed, existing: kept.length - filed, dropped };
  }
}
