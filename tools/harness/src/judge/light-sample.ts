import { createHash } from "node:crypto";

export const SAMPLE_ONE_IN = 5;
export const SAMPLE_WINDOW_DAYS = 7;
export const SAMPLE_MINIMUM = 60;
export const SAMPLE_LIMIT_PERCENT = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface LightMerge {
  readonly pr: number;
  readonly mergedAt: Date;
  readonly ruleBreak: boolean;
}

export interface LightSampleMeasure {
  readonly sampled: number;
  readonly ruleBreaks: number;
  readonly limitPassed: boolean;
}

export function isPicked(pr: number): boolean {
  const digest = createHash("sha256").update(String(pr)).digest();
  return digest.readUInt32BE(0) % SAMPLE_ONE_IN === 0;
}

function inWindow(mergedAt: Date, now: Date): boolean {
  const end = now.getTime();
  const start = end - SAMPLE_WINDOW_DAYS * DAY_MS;
  const at = mergedAt.getTime();
  return at >= start && at <= end;
}

export function measureLightSample(
  merges: readonly LightMerge[],
  now: Date,
  pick: (pr: number) => boolean = isPicked,
): LightSampleMeasure {
  const sampled = merges.filter(
    (merge) => pick(merge.pr) && inWindow(merge.mergedAt, now),
  );
  const ruleBreaks = sampled.filter((merge) => merge.ruleBreak).length;
  return {
    sampled: sampled.length,
    ruleBreaks,
    limitPassed:
      sampled.length >= SAMPLE_MINIMUM &&
      ruleBreaks * 100 > SAMPLE_LIMIT_PERCENT * sampled.length,
  };
}
