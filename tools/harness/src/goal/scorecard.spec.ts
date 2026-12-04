import { beforeEach, describe, expect, it, vi } from "vitest";
import { goalNumbers, hardLimitQuestions, loopIdeas } from "./goal-metrics.js";
import {
  renderScorecard,
  scorecardOf,
  ScorecardError,
  shorterScorecard,
} from "./scorecard.js";

vi.mock("./goal-metrics.js", () => ({
  goalNumbers: vi.fn(),
  hardLimitQuestions: vi.fn(),
  loopIdeas: vi.fn(),
}));

const NOW = new Date("2026-12-15T12:00:00.000Z");
const WEEK = {
  from: "2026-12-08T12:00:00.000Z",
  to: "2026-12-15T12:00:00.000Z",
};
const FORTNIGHT = {
  from: "2026-12-01T12:00:00.000Z",
  to: "2026-12-15T12:00:00.000Z",
};
const SHARE = { inFlight: 5, factory: 2, share: 0.4, limit: 0.3 };
const SOURCE = {
  facts: {
    closed: [],
    mergedLinks: new Set<number>(),
    events: [],
    inFlight: [],
    decisions: [],
  },
  open: [],
  skippedLines: 0,
  harnessIdeas: new Set<string>(),
};
const KEPT_LINE =
  '<!-- loop-scorecard-baseline {"from":"2026-11-01T00:00:00.000Z","to":"2026-11-15T00:00:00.000Z","productOutcomesPerWeek":9,"ownerInterruptsPerWeek":8,"factoryShare":0.5} -->';

beforeEach(() => {
  vi.mocked(goalNumbers).mockImplementation((_, window) => ({
    productOutcomes: window.from === FORTNIGHT.from ? 7 : 3,
    ownerInterrupts: window.from === FORTNIGHT.from ? 10 : 2,
    factoryShare: SHARE,
  }));
  vi.mocked(loopIdeas).mockReturnValue({ kept: ["0001"], reverted: [] });
  vi.mocked(hardLimitQuestions).mockReturnValue([
    { issue: 7, title: "ask @owner <!-- x:end --> now" },
  ]);
});

describe("the scorecard", () => {
  it("records the two weeks before the first run as the baseline, per week", () => {
    const card = scorecardOf(SOURCE, "no baseline yet", NOW);
    expect(card.window).toEqual(WEEK);
    expect(card.productOutcomes).toBe(3);
    expect(card.baseline).toEqual({
      ...FORTNIGHT,
      productOutcomesPerWeek: 3.5,
      ownerInterruptsPerWeek: 5,
      factoryShare: 0.4,
    });
  });

  it("keeps the baseline the issue already holds", () => {
    const card = scorecardOf(SOURCE, `text\r\n${KEPT_LINE}\r\n`, NOW);
    expect(card.baseline.productOutcomesPerWeek).toBe(9);
    expect(card.baseline.from).toBe("2026-11-01T00:00:00.000Z");
  });

  it("refuses a baseline line it cannot read, so it is never replaced silently", () => {
    expect(() =>
      scorecardOf(SOURCE, "<!-- loop-scorecard-baseline {oops -->", NOW),
    ).toThrow(ScorecardError);
  });

  it("renders every figure and a baseline line it reads back", () => {
    const block = renderScorecard(scorecardOf(SOURCE, "", NOW));
    expect(block).toContain("Product outcomes closed: 3 (baseline 3.5 a week)");
    expect(block).toContain(
      "Owner interrupts: 2, target at most 3 (baseline 5 a week)",
    );
    expect(block).toContain("40% (2 of 5), limit 30% (baseline 40%)");
    expect(block).toContain("Loop ideas kept: 0001; reverted: none");
    expect(scorecardOf(SOURCE, block, NOW).baseline).toEqual(
      scorecardOf(SOURCE, "", NOW).baseline,
    );
  });

  it("says how many ledger lines it could not read, and nothing when none", () => {
    const short = scorecardOf({ ...SOURCE, skippedLines: 2 }, "", NOW);
    expect(short.skippedLines).toBe(2);
    expect(renderScorecard(short)).toContain(
      "- Ledger lines skipped as malformed: 2",
    );
    expect(renderScorecard(scorecardOf(SOURCE, "", NOW))).not.toContain(
      "skipped",
    );
  });

  it("cuts a long title and offers a shorter block of issue numbers only", () => {
    vi.mocked(hardLimitQuestions).mockReturnValue([
      { issue: 7, title: "x".repeat(300) },
      { issue: 9, title: "short" },
    ]);
    const card = scorecardOf(SOURCE, "", NOW);
    expect(renderScorecard(card)).toContain(`  - #7 ${"x".repeat(79)}…\n`);
    const shorter = shorterScorecard(card);
    expect(shorter).toContain("  - #7, #9\n");
    expect(shorter).not.toContain("short");
    expect(scorecardOf(SOURCE, shorter, NOW).baseline).toEqual(card.baseline);
  });

  it("mentions nobody and opens no marker from an issue title", () => {
    const block = renderScorecard(scorecardOf(SOURCE, "", NOW));
    expect(block).toContain("#7");
    expect(block).not.toContain("@owner");
    expect(block).not.toContain("<!-- x:end -->");
  });
});
