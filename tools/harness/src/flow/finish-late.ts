export interface PaneResult {
  pane: string;
  at: number;
}

export interface PaneFinish {
  pane: string;
  at: number;
  used: boolean;
}

export interface UndetectedSplit {
  neverNoticed: number;
  late: number;
  lagSeconds: number[];
}

function nearestUnused(
  available: readonly PaneFinish[],
  result: PaneResult,
): PaneFinish | undefined {
  return available
    .filter((f) => !f.used && f.pane === result.pane)
    .sort((a, b) => Math.abs(a.at - result.at) - Math.abs(b.at - result.at))[0];
}

export function splitUndetected(
  undetected: readonly PaneResult[],
  finishes: readonly PaneFinish[],
): UndetectedSplit {
  const panesWithFinish = new Set(finishes.map((f) => f.pane));
  const available = finishes.map((f) => ({ ...f }));
  const split: UndetectedSplit = { neverNoticed: 0, late: 0, lagSeconds: [] };
  for (const result of [...undetected].sort((a, b) => a.at - b.at)) {
    if (!panesWithFinish.has(result.pane)) {
      split.neverNoticed += 1;
      continue;
    }
    split.late += 1;
    const match = nearestUnused(available, result);
    if (match !== undefined) {
      match.used = true;
      split.lagSeconds.push(Math.max(0, match.at - result.at) / 1000);
    }
  }
  return split;
}
