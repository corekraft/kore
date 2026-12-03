import { seededRandom } from "./seeded-random.js";

export interface IntervalOptions {
  seed: number;
  resamples: number;
  confidence: number;
}

export interface Interval {
  low: number;
  high: number;
}

const mean = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length;

const pick = (values: number[], draw: number): number =>
  values[Math.floor(draw * values.length)] as number;

export function bootstrapDifferenceInterval(
  first: number[],
  second: number[],
  { seed, resamples, confidence }: IntervalOptions,
): Interval {
  if (!Number.isInteger(resamples) || resamples < 1) {
    throw new RangeError(
      `resamples must be a positive whole number, got ${resamples}`,
    );
  }
  const random = seededRandom(seed);
  const differences: number[] = [];
  for (let r = 0; r < resamples; r++) {
    const left = Array.from({ length: first.length }, () =>
      pick(first, random()),
    );
    const right = Array.from({ length: second.length }, () =>
      pick(second, random()),
    );
    differences.push(mean(left) - mean(right));
  }
  differences.sort((a, b) => a - b);
  const tail = (1 - confidence) / 2;
  const lowRank = Math.floor(tail * resamples);
  const highRank = Math.min(
    resamples - 1,
    Math.ceil((1 - tail) * resamples) - 1,
  );
  return {
    low: differences[lowRank] as number,
    high: differences[highRank] as number,
  };
}
