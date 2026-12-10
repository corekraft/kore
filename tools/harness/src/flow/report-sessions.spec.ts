import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildReport } from "./report.js";
import { mergedSessions, type MergedSessions } from "./merged-sessions.js";
import { time } from "./github-waits.js";
import { inWindow, scopeOf, windowOf } from "./scope.js";
import { unstampedSpawns } from "./idea-metrics.js";
import { newLife } from "./toil.js";
import {
  ASOF,
  SCOPE,
  WINDOW,
  cover,
  fakeLife,
  fakeTally,
} from "./report-support.js";

vi.mock("./bottleneck.js");
vi.mock("./github-waits.js");
vi.mock("./idea-metrics.js");
vi.mock("./merged-sessions.js");
vi.mock("./re-review-rates.js");
vi.mock("./review-handoff.js");
vi.mock("./select.js");
vi.mock("./scope.js");
vi.mock("./source-figures.js");
vi.mock("./stage-of.js");
vi.mock("./tally.js");
vi.mock("./toil.js");

beforeEach(() => {
  vi.mocked(scopeOf).mockReturnValue(SCOPE);
  vi.mocked(windowOf).mockReturnValue(WINDOW);
  vi.mocked(time).mockImplementation((e) => Number(e.id));
  vi.mocked(inWindow).mockReturnValue(true);
  vi.mocked(newLife).mockReturnValue(fakeLife());
  cover(new Map());
  vi.mocked(unstampedSpawns).mockReturnValue({ total: 0, withReason: 0 });
});

describe("buildReport sessions per merged change: split at the caller's time, on request only", () => {
  it("adds the sessions split to the report when asked, at the time the caller gives", () => {
    fakeTally();
    const split = { at: "x", before: {}, after: {} } as MergedSessions;
    vi.mocked(mergedSessions).mockReturnValue(split);

    const r = buildReport([], {
      asOf: ASOF,
      minCompletedIdeas: 1,
      splitAt: new Date(500),
      sessionsPerMerged: true,
    });

    expect(r.mergedSessionsSplit).toBe(split);
    expect(mergedSessions).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ splitAt: new Date(500) }),
      expect.any(Function),
    );
  });

  it("leaves the sessions split out, and computes none, when not asked, even with a split time", () => {
    fakeTally();

    const r = buildReport([], {
      asOf: ASOF,
      minCompletedIdeas: 1,
      splitAt: new Date(500),
    });

    expect("mergedSessionsSplit" in r).toBe(false);
    expect(mergedSessions).not.toHaveBeenCalled();
  });
});
