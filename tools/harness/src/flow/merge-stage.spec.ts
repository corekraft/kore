import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Kind, LedgerEvent } from "../ledger/index.js";
import { mergeStageSplit, mergeStageSplitIn } from "./merge-stage.js";
import { earliest, figureOf, type IntervalFigure } from "./review-handoff.js";
import { inWindow } from "./scope.js";

vi.mock("./review-handoff.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./review-handoff.js")>()),
  earliest: vi.fn(),
  figureOf: vi.fn(),
}));

vi.mock("./scope.js", () => ({
  inWindow: vi.fn(),
}));

const ALL: [number, number] = [-Infinity, Infinity];

function figureFor(seconds: number[]): IntervalFigure {
  return {
    count: seconds.length,
    p50Seconds: seconds[0] ?? null,
    p60Seconds: seconds[seconds.length - 1] ?? null,
  };
}

const ms = (seconds: number): number => seconds * 1000;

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

function secondsGiven(): number[][] {
  return vi.mocked(figureOf).mock.calls.map(([seconds]) => seconds);
}

function call(n: number): Parameters<typeof earliest> {
  const args = vi.mocked(earliest).mock.calls[n];
  if (args === undefined) {
    throw new Error(
      `earliest was called ${vi.mocked(earliest).mock.calls.length} times, not ${n + 1}`,
    );
  }
  return args;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(inWindow).mockReturnValue(true);
  vi.mocked(figureOf).mockImplementation(figureFor);
});

describe("mergeStageSplit splits a merged change's merge stage into three parts", () => {
  it("reads time to review start, review time and queue wait, which add up to the merge stage", () => {
    vi.mocked(earliest)
      .mockReturnValueOnce(ms(150))
      .mockReturnValueOnce(ms(0))
      .mockReturnValueOnce(ms(30))
      .mockReturnValueOnce(ms(100));
    const split = mergeStageSplit(
      [opened(0, 1), started(30, 1), verdict(100, 1), merged(150, 1)],
      ALL,
    );
    expect(secondsGiven()).toEqual([[50], [30], [70]]);
    expect(split).toEqual({
      queueWait: figureFor([50]),
      timeToReviewStart: figureFor([30]),
      reviewTime: figureFor([70]),
    });
  });

  it("asks for each pull request's merge, opening, review start and verdict in turn, each from its bound", () => {
    vi.mocked(earliest)
      .mockReturnValueOnce(ms(150))
      .mockReturnValueOnce(ms(0))
      .mockReturnValueOnce(ms(30))
      .mockReturnValueOnce(ms(100));
    mergeStageSplit(
      [opened(0, 1), started(30, 1), verdict(100, 1), merged(150, 1)],
      ALL,
    );
    const [pull, mergedKeep, mergedFrom] = call(0);
    expect(pull).toEqual([
      opened(0, 1),
      started(30, 1),
      verdict(100, 1),
      merged(150, 1),
    ]);
    expect(mergedKeep(merged(150, 1))).toBe(true);
    expect(mergedKeep(opened(0, 1))).toBe(false);
    expect(mergedFrom).toBe(-Infinity);
    const [, openedKeep, openedFrom] = call(1);
    expect(openedKeep(opened(0, 1))).toBe(true);
    expect(openedKeep(merged(150, 1))).toBe(false);
    expect(openedFrom).toBe(-Infinity);
    const [, startedKeep, startedFrom] = call(2);
    expect(startedKeep(started(30, 1))).toBe(true);
    expect(startedKeep(verdict(90, 1))).toBe(false);
    expect(startedFrom).toBe(ms(0));
    const [, verdictKeep, verdictFrom] = call(3);
    expect(verdictKeep(verdict(100, 1))).toBe(true);
    expect(verdictKeep(started(30, 1))).toBe(false);
    expect(verdictFrom).toBe(ms(30));
  });

  it("reads queue wait from the opening when no review started, and reads no review part", () => {
    vi.mocked(earliest)
      .mockReturnValueOnce(ms(100))
      .mockReturnValueOnce(ms(0))
      .mockReturnValueOnce(undefined);
    mergeStageSplit([opened(0, 1), merged(100, 1)], ALL);
    expect(secondsGiven()).toEqual([[100], [], []]);
  });

  it("reads queue wait from the review start when no verdict was recorded", () => {
    vi.mocked(earliest)
      .mockReturnValueOnce(ms(100))
      .mockReturnValueOnce(ms(0))
      .mockReturnValueOnce(ms(30))
      .mockReturnValueOnce(undefined);
    mergeStageSplit([opened(0, 1), started(30, 1), merged(100, 1)], ALL);
    expect(secondsGiven()).toEqual([[70], [30], []]);
  });
});

describe("mergeStageSplit leaves out what it cannot place", () => {
  it("counts no change that has not merged", () => {
    vi.mocked(earliest).mockReturnValueOnce(undefined);
    mergeStageSplit([opened(0, 1), started(10, 1), verdict(20, 1)], ALL);
    expect(secondsGiven()).toEqual([[], [], []]);
    expect(inWindow).not.toHaveBeenCalled();
  });

  it("treats a review that started after the merge as no review", () => {
    vi.mocked(earliest)
      .mockReturnValueOnce(ms(100))
      .mockReturnValueOnce(ms(0))
      .mockReturnValueOnce(ms(200));
    mergeStageSplit([opened(0, 1), merged(100, 1), started(200, 1)], ALL);
    expect(secondsGiven()).toEqual([[100], [], []]);
  });

  it("counts a merged change only when its merge falls inside the window", () => {
    const window: [number, number] = [500_000, 2_000_000];
    vi.mocked(earliest)
      .mockReturnValueOnce(ms(100))
      .mockReturnValueOnce(ms(1100))
      .mockReturnValueOnce(ms(1000))
      .mockReturnValueOnce(undefined);
    vi.mocked(inWindow).mockImplementation((_span, at) => at >= ms(1000));
    mergeStageSplit(
      [opened(0, 1), merged(100, 1), opened(1000, 2), merged(1100, 2)],
      window,
    );
    expect(inWindow).toHaveBeenCalledWith(window, ms(100));
    expect(inWindow).toHaveBeenCalledWith(window, ms(1100));
    expect(call(2)[0]).toEqual([opened(1000, 2), merged(1100, 2)]);
    expect(secondsGiven()).toEqual([[100], [], []]);
  });
});

describe("mergeStageSplit reads only what was recorded", () => {
  it("reads every part from no seconds when there are no events", () => {
    expect(mergeStageSplit([], ALL)).toEqual({
      queueWait: figureFor([]),
      timeToReviewStart: figureFor([]),
      reviewTime: figureFor([]),
    });
    expect(secondsGiven()).toEqual([[], [], []]);
  });
});

describe("mergeStageSplitIn adds the split only when the report asks for it", () => {
  const events = [opened(0, 1), merged(100, 1)];

  it("adds no mergeStageSplit key while the merge stage is not asked for", () => {
    expect(mergeStageSplitIn(events, ALL, {})).toEqual({});
    expect(mergeStageSplitIn(events, ALL, { mergeStage: false })).toEqual({});
    expect(earliest).not.toHaveBeenCalled();
  });

  it("adds the split under mergeStageSplit when the merge stage is asked for", () => {
    vi.mocked(earliest)
      .mockReturnValueOnce(ms(100))
      .mockReturnValueOnce(ms(0))
      .mockReturnValueOnce(undefined);
    expect(mergeStageSplitIn(events, ALL, { mergeStage: true })).toEqual({
      mergeStageSplit: {
        queueWait: figureFor([100]),
        timeToReviewStart: figureFor([]),
        reviewTime: figureFor([]),
      },
    });
    expect(secondsGiven()).toEqual([[100], [], []]);
  });
});
