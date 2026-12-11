export type Timing = { minimum: number; median: number };

const median = (xs: number[]): number =>
  [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)] as number;

const elapsed = (fn: () => void): number => {
  const start = performance.now();
  fn();
  return performance.now() - start;
};

export const timeInTurns = (
  fns: (() => void)[],
  measure: (fn: () => void) => number = elapsed,
  rounds = 9,
): Timing[] => {
  const samples = fns.map((): number[] => []);
  for (let round = 0; round < rounds; round++) {
    fns.forEach((fn, i) => samples[i]?.push(measure(fn)));
  }
  return samples.map((xs) => ({
    minimum: Math.min(...xs),
    median: median(xs),
  }));
};
