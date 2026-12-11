import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import type { ReportOptions } from "./report.js";
import { mergedSessionsSplitIn } from "./merged-sessions-split.js";
import { mergedSessions, type MergedSessions } from "./merged-sessions.js";
import type { Tally } from "./tally.js";

vi.mock("./merged-sessions.js");

const EVENTS: LedgerEvent[] = [];
const SPLIT_AT = new Date(5_000);
const SESSIONS = { split: "figures" } as unknown as MergedSessions;

function tallyOf(activeSeconds: number): Tally {
  return { activeSecondsIn: vi.fn(() => activeSeconds) } as unknown as Tally;
}

beforeEach(() => {
  vi.mocked(mergedSessions).mockReturnValue(SESSIONS);
});

describe("mergedSessionsSplitIn: the split is read only when asked for", () => {
  it("gives no split when sessions per merged change were not asked for", () => {
    const options = { splitAt: SPLIT_AT } as ReportOptions;
    expect(mergedSessionsSplitIn(EVENTS, options, tallyOf(0))).toEqual({});
    expect(mergedSessions).not.toHaveBeenCalled();
  });

  it("gives no split when no split time was given", () => {
    const options = { sessionsPerMerged: true } as ReportOptions;
    expect(mergedSessionsSplitIn(EVENTS, options, tallyOf(0))).toEqual({});
    expect(mergedSessions).not.toHaveBeenCalled();
  });
});

describe("mergedSessionsSplitIn: the split reads the merged sessions at the split time", () => {
  it("returns the merged sessions under mergedSessionsSplit, read at the split time", () => {
    const options = {
      sessionsPerMerged: true,
      splitAt: SPLIT_AT,
    } as ReportOptions;
    expect(mergedSessionsSplitIn(EVENTS, options, tallyOf(0))).toEqual({
      mergedSessionsSplit: SESSIONS,
    });
    expect(mergedSessions).toHaveBeenCalledWith(
      EVENTS,
      { sessionsPerMerged: true, splitAt: SPLIT_AT },
      expect.any(Function),
    );
  });

  it("measures each session's span with the tally's active seconds", () => {
    const activeSecondsIn = vi.fn(() => 42);
    const tally = { activeSecondsIn } as unknown as Tally;
    const options = {
      sessionsPerMerged: true,
      splitAt: SPLIT_AT,
    } as ReportOptions;
    mergedSessionsSplitIn(EVENTS, options, tally);
    const measure = vi.mocked(mergedSessions).mock.calls[0]?.[2];
    expect(measure?.([1_000, 2_000])).toBe(42);
    expect(activeSecondsIn).toHaveBeenCalledWith([1_000, 2_000]);
  });
});
