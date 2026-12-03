export const footprintBreachCeilingPercent = 85;

export type FootprintBreach =
  | {
      rule: "memory";
      usedPercentAtPeak: number;
      ceilingPercent: number;
    }
  | {
      rule: "oomkilled";
      pods: string[];
    };

export interface FootprintVerdict {
  breached: boolean;
  breaches: FootprintBreach[];
}

export interface FootprintVerdictInput {
  peakInUseMiB: number;
  vmMemoryMiB: number;
  oomKilledPods: string[];
}

export function judgeFootprint(input: FootprintVerdictInput): FootprintVerdict {
  const breaches: FootprintBreach[] = [];
  if (
    input.peakInUseMiB * 100 >
    footprintBreachCeilingPercent * input.vmMemoryMiB
  ) {
    breaches.push({
      rule: "memory",
      usedPercentAtPeak:
        Math.round((input.peakInUseMiB / input.vmMemoryMiB) * 1000) / 10,
      ceilingPercent: footprintBreachCeilingPercent,
    });
  }
  if (input.oomKilledPods.length > 0) {
    breaches.push({ rule: "oomkilled", pods: [...input.oomKilledPods] });
  }
  return { breached: breaches.length > 0, breaches };
}
