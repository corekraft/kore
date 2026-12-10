import { describe, expect, it } from "vitest";
import {
  isPicked,
  measureLightSample,
  type LightMerge,
  SAMPLE_MINIMUM,
} from "./light-sample.js";

const NOW = new Date("2026-12-10T12:00:00Z");
const DAY_MS = 24 * 60 * 60 * 1000;
const YESTERDAY = new Date(NOW.getTime() - DAY_MS);

const everyPick = (): boolean => true;
const oddPicks = (pr: number): boolean => pr % 2 === 1;

function range(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index + 1);
}

function merge(
  pr: number,
  ruleBreak: boolean,
  mergedAt: Date = YESTERDAY,
): LightMerge {
  return { pr, mergedAt, ruleBreak };
}

describe("the pick for a light merge", () => {
  it("picks the same pull requests every time it is asked", () => {
    const first = range(500).map((pr) => isPicked(pr));
    const second = range(500).map((pr) => isPicked(pr));
    expect(second).toEqual(first);
  });

  it("picks about one light merge in five", () => {
    const count = range(1000).filter((pr) => isPicked(pr)).length;
    expect(count).toBeGreaterThan(150);
    expect(count).toBeLessThan(250);
  });
});

describe("the limit on rule breaks in sampled light merges", () => {
  it("does not pass with one break in 60", () => {
    const merges = range(SAMPLE_MINIMUM).map((pr) => merge(pr, pr === 1));
    expect(measureLightSample(merges, NOW, everyPick)).toEqual({
      sampled: SAMPLE_MINIMUM,
      ruleBreaks: 1,
      limitPassed: false,
    });
  });

  it("passes with two breaks in 60", () => {
    const merges = range(SAMPLE_MINIMUM).map((pr) => merge(pr, pr <= 2));
    expect(measureLightSample(merges, NOW, everyPick)).toEqual({
      sampled: SAMPLE_MINIMUM,
      ruleBreaks: 2,
      limitPassed: true,
    });
  });

  it("does not pass with fewer than 60 sampled merges, however many breaks", () => {
    const merges = range(SAMPLE_MINIMUM - 1).map((pr) => merge(pr, true));
    expect(measureLightSample(merges, NOW, everyPick).limitPassed).toBe(false);
  });
});

describe("the sample window", () => {
  it("counts only the merges the pick takes", () => {
    const merges = range(120).map((pr) => merge(pr, pr % 2 === 0));
    expect(measureLightSample(merges, NOW, oddPicks)).toEqual({
      sampled: 60,
      ruleBreaks: 0,
      limitPassed: false,
    });
  });

  it("counts only merges in the 7 days before now", () => {
    const eightDaysAgo = new Date(NOW.getTime() - 8 * DAY_MS);
    const merges = [
      ...range(SAMPLE_MINIMUM).map((pr) => merge(pr, false)),
      ...range(5).map((pr) => merge(100 + pr, true, eightDaysAgo)),
    ];
    expect(measureLightSample(merges, NOW, everyPick)).toEqual({
      sampled: SAMPLE_MINIMUM,
      ruleBreaks: 0,
      limitPassed: false,
    });
  });

  it("does not count a merge that is later than now", () => {
    const tomorrow = new Date(NOW.getTime() + DAY_MS);
    const merges = range(3).map((pr) => merge(pr, true, tomorrow));
    expect(measureLightSample(merges, NOW, everyPick).sampled).toBe(0);
  });

  it("reports nothing sampled and no pass when there are no merges", () => {
    expect(measureLightSample([], NOW, everyPick)).toEqual({
      sampled: 0,
      ruleBreaks: 0,
      limitPassed: false,
    });
  });
});
