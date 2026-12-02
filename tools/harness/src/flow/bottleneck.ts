import type { Tally } from "./tally.js";
import type { Stage } from "./stage-of.js";

export interface Bottleneck {
  stage: Stage;
  waitingSeconds: number;
  share: number;
}

export function nameBottleneck(
  tally: Tally,
  completed: number,
  minCompletedIdeas: number,
): { bottleneck: Bottleneck | null; bottleneckNote: string | null } {
  const stages = [...tally.totals.entries()];
  const totalMs = stages.reduce((sum, [, s]) => sum + s.waitingMs, 0);
  const [stage, worst] = stages.reduce((a, b) =>
    b[1].waitingMs > a[1].waitingMs ? b : a,
  );
  if (completed < minCompletedIdeas) {
    return {
      bottleneck: null,
      bottleneckNote: `Not enough data: ${completed} of ${minCompletedIdeas} completed ideas needed to name a bottleneck.`,
    };
  }
  if (totalMs === 0) {
    return {
      bottleneck: null,
      bottleneckNote: "No waiting time recorded, so there is no bottleneck.",
    };
  }
  return {
    bottleneck: {
      stage,
      waitingSeconds: worst.waitingMs / 1000,
      share: Math.round((worst.waitingMs / totalMs) * 10_000) / 10_000,
    },
    bottleneckNote: null,
  };
}
