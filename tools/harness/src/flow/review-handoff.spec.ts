import { describe, expect, it } from "vitest";
import type { Kind, LedgerEvent } from "../ledger/index.js";
import { reviewHandoff } from "./review-handoff.js";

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
const started = (s: number, n: number) =>
  event(s, "review.run", n, "started:abc1234");
const verdict = (s: number, n: number) =>
  event(s, "review.run", n, "posted:abc1234");

describe("reviewHandoff splits the open to verdict wait into two intervals", () => {
  it("reads open to review start and review start to verdict per pull request", () => {
    const figures = reviewHandoff(
      [opened(0, 1), started(30, 1), verdict(90, 1)],
      ALL,
    );
    expect(figures.openToStart).toEqual({
      count: 1,
      p50Seconds: 30,
      p60Seconds: 30,
    });
    expect(figures.startToVerdict).toEqual({
      count: 1,
      p50Seconds: 60,
      p60Seconds: 60,
    });
  });

  it("reads the nearest-rank p50 and p60 over several pull requests", () => {
    const events = [10, 20, 30, 40, 50].flatMap((gap, i) => [
      opened(0, i + 1),
      started(gap, i + 1),
      verdict(gap + 5, i + 1),
    ]);
    expect(reviewHandoff(events, ALL).openToStart).toEqual({
      count: 5,
      p50Seconds: 30,
      p60Seconds: 30,
    });
  });

  it("uses the first review start and the first verdict after it, so a rerun does not stretch the interval", () => {
    const figures = reviewHandoff(
      [
        opened(0, 1),
        started(10, 1),
        event(40, "review.run", 1, "rerun:abc1234"),
        started(41, 1),
        verdict(100, 1),
        verdict(900, 1),
      ],
      ALL,
    );
    expect(figures.openToStart.p50Seconds).toBe(10);
    expect(figures.startToVerdict.p50Seconds).toBe(90);
  });

  it("reads no start to verdict interval for a pull request whose review has not started, and counts it for neither", () => {
    const figures = reviewHandoff([opened(0, 1), verdict(500, 1)], ALL);
    expect(figures.openToStart).toEqual({
      count: 0,
      p50Seconds: null,
      p60Seconds: null,
    });
    expect(figures.startToVerdict.count).toBe(0);
  });

  it("reads only the open to start interval while the verdict is still missing", () => {
    const figures = reviewHandoff([opened(0, 1), started(20, 1)], ALL);
    expect(figures.openToStart.count).toBe(1);
    expect(figures.startToVerdict.count).toBe(0);
  });
});

describe("reviewHandoff leaves out what it cannot place", () => {
  it("leaves out a review that started before its pull request was recorded open", () => {
    const figures = reviewHandoff(
      [started(5, 1), opened(10, 1), verdict(60, 1)],
      ALL,
    );
    expect(figures.openToStart.count).toBe(0);
  });

  it("counts a pull request only when it opened inside the window", () => {
    const figures = reviewHandoff(
      [
        opened(0, 1),
        started(10, 1),
        verdict(20, 1),
        opened(1000, 2),
        started(1010, 2),
        verdict(1020, 2),
      ],
      [500_000, 2_000_000],
    );
    expect(figures.openToStart.count).toBe(1);
    expect(figures.openToStart.p50Seconds).toBe(10);
  });
});

describe("reviewHandoff reads only what was recorded", () => {
  it("reads the figures as null, never zero, with no events", () => {
    expect(reviewHandoff([], ALL)).toEqual({
      openToStart: { count: 0, p50Seconds: null, p60Seconds: null },
      startToVerdict: { count: 0, p50Seconds: null, p60Seconds: null },
    });
  });
});
