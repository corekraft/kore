import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  isPicked,
  measureLightSample,
  type LightMerge,
  SAMPLE_MINIMUM,
} from "./light-sample.js";

vi.mock("node:crypto", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:crypto")>()),
  createHash: vi.fn(),
}));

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

function digestStarting(first32Bits: number): void {
  const digest = Buffer.alloc(32);
  digest.writeUInt32BE(first32Bits, 0);
  const hash = { update: vi.fn(), digest: vi.fn(() => digest) };
  hash.update.mockReturnValue(hash);
  vi.mocked(createHash).mockReturnValue(hash as never);
}

describe("the pick for a light merge", () => {
  it("hashes the pull request number with sha256", () => {
    digestStarting(0);
    isPicked(42);
    expect(createHash).toHaveBeenCalledWith("sha256");
    const hash = vi.mocked(createHash).mock.results[0]?.value as {
      update: ReturnType<typeof vi.fn>;
    };
    expect(hash.update).toHaveBeenCalledWith("42");
  });

  it("picks a pull request whose digest divides evenly by five", () => {
    digestStarting(10);
    expect(isPicked(1)).toBe(true);
  });

  it("does not pick a pull request whose digest does not divide evenly by five", () => {
    digestStarting(7);
    expect(isPicked(1)).toBe(false);
  });

  it("picks one in five of the digests it is given", () => {
    const picks = range(10).map((digest) => {
      digestStarting(digest);
      return isPicked(1);
    });
    expect(picks.filter(Boolean)).toHaveLength(2);
  });

  it("gives the same pick for the same pull request every time", () => {
    digestStarting(15);
    const first = isPicked(9);
    digestStarting(15);
    expect(isPicked(9)).toBe(first);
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
