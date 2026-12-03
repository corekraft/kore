export interface FinishLag {
  samples: number;
  median: number | null;
  p90: number | null;
}

const minutes = (seconds: number) => Math.round((seconds / 60) * 100) / 100;

function median(sorted: readonly number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

function nearestRank(sorted: readonly number[], percent: number): number {
  const rank = Math.ceil((percent * sorted.length) / 100);
  return sorted[rank - 1] as number;
}

export function finishLag(lagSeconds: readonly number[]): FinishLag {
  if (lagSeconds.length === 0) {
    return { samples: 0, median: null, p90: null };
  }
  const sorted = [...lagSeconds].sort((a, b) => a - b);
  return {
    samples: sorted.length,
    median: minutes(median(sorted)),
    p90: minutes(nearestRank(sorted, 90)),
  };
}
