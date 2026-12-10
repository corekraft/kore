import { describe, expect, it } from "vitest";
import type { Kind, LedgerEvent } from "../ledger/index.js";
import { mergeStageSplit, mergeStageSplitIn } from "./merge-stage.js";

const ALL: [number, number] = [-Infinity, Infinity];

function event(
  seconds: number,
  kind: Kind,
  number: number,
  label?: string,
): LedgerEvent {
  const at = new Date(seconds * 1000).toISOString();
  return {
    schema: 1,
    id: `${kind}-${number}-${seconds}`,
    source: "claude",
    kind,
    occurredAt: at,
    recordedAt: at,
    number,
    ...(label === undefined ? {} : { label }),
  } satisfies LedgerEvent;
}

const opened = (s: number, n: number) => event(s, "pr.opened", n);
const merged = (s: number, n: number) => event(s, "pr.merged", n);
const started = (s: number, n: number) =>
  event(s, "review.run", n, "started:abc1234");
const verdict = (s: number, n: number) =>
  event(s, "review.run", n, "posted:abc1234");

describe("mergeStageSplit splits a merged change's merge stage into three parts", () => {
  it("reads time to review start, review time and queue wait, which add up to the merge stage", () => {
    const split = mergeStageSplit(
      [opened(0, 1), started(30, 1), verdict(90, 1), merged(150, 1)],
      ALL,
    );
    expect(split.timeToReviewStart).toEqual({
      count: 1,
      p50Seconds: 30,
      p60Seconds: 30,
    });
    expect(split.reviewTime).toEqual({
      count: 1,
      p50Seconds: 60,
      p60Seconds: 60,
    });
    expect(split.queueWait).toEqual({
      count: 1,
      p50Seconds: 60,
      p60Seconds: 60,
    });
  });

  it("reads queue wait from the opening when no review started, and reads no review part", () => {
    const split = mergeStageSplit([opened(0, 1), merged(100, 1)], ALL);
    expect(split.queueWait.p50Seconds).toBe(100);
    expect(split.timeToReviewStart.count).toBe(0);
    expect(split.reviewTime.count).toBe(0);
  });

  it("reads queue wait from the review start when no verdict was recorded", () => {
    const split = mergeStageSplit(
      [opened(0, 1), started(30, 1), merged(100, 1)],
      ALL,
    );
    expect(split.queueWait.p50Seconds).toBe(70);
    expect(split.timeToReviewStart.p50Seconds).toBe(30);
    expect(split.reviewTime.count).toBe(0);
  });
});

describe("mergeStageSplit leaves out what it cannot place", () => {
  it("counts no change that has not merged", () => {
    const split = mergeStageSplit(
      [opened(0, 1), started(10, 1), verdict(20, 1)],
      ALL,
    );
    expect(split.queueWait.count).toBe(0);
    expect(split.timeToReviewStart.count).toBe(0);
  });

  it("treats a review that started after the merge as no review", () => {
    const split = mergeStageSplit(
      [opened(0, 1), merged(100, 1), started(200, 1)],
      ALL,
    );
    expect(split.timeToReviewStart.count).toBe(0);
    expect(split.queueWait.p50Seconds).toBe(100);
  });

  it("counts a merged change only when its merge falls inside the window", () => {
    const split = mergeStageSplit(
      [opened(0, 1), merged(100, 1), opened(1000, 2), merged(1100, 2)],
      [500_000, 2_000_000],
    );
    expect(split.queueWait.count).toBe(1);
    expect(split.queueWait.p50Seconds).toBe(100);
  });
});

describe("mergeStageSplit reads only what was recorded", () => {
  it("reads every part as null, never zero, with no events", () => {
    const none = { count: 0, p50Seconds: null, p60Seconds: null };
    expect(mergeStageSplit([], ALL)).toEqual({
      queueWait: none,
      timeToReviewStart: none,
      reviewTime: none,
    });
  });
});

describe("mergeStageSplitIn adds the split only when the report asks for it", () => {
  const events = [opened(0, 1), merged(100, 1)];

  it("adds no mergeStageSplit key while the merge stage is not asked for", () => {
    expect(mergeStageSplitIn(events, ALL, {})).toEqual({});
    expect(mergeStageSplitIn(events, ALL, { mergeStage: false })).toEqual({});
  });

  it("adds the split under mergeStageSplit when the merge stage is asked for", () => {
    const result = mergeStageSplitIn(events, ALL, { mergeStage: true });
    expect(result.mergeStageSplit?.queueWait.p50Seconds).toBe(100);
  });
});
