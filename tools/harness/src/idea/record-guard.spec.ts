// A harness idea's guard metric in its record (#2406): rendered after the hypothesis block and
// read back with it; an idea that declares none reads as before.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGuard, renderGuard } from "./guard.js";
import { parseIdea, renderIdea } from "./record.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./tier.js", () => ({
  readTier: vi.fn(() => undefined),
  renderTier: vi.fn(() => []),
}));
vi.mock("./guard.js", () => ({ readGuard: vi.fn(), renderGuard: vi.fn() }));

const HARNESS = {
  metric: "evidenceAudit.falseRefusals",
  direction: "down" as const,
  window: "7d",
};
const TEXT = [
  "---",
  "summary: s",
  "hypothesis: h",
  "expected-outcome: e",
  "measurement: m",
  "safety-pattern: no-behaviour-change",
  "date: 2026-11-29",
  "kind: harness",
  "hypothesis-metric: evidenceAudit.falseRefusals",
  "hypothesis-direction: down",
  "hypothesis-window: 7d",
  "guard-metric: evidenceAudit.wouldPassMissing",
  "---",
  "",
].join("\n");
const IDEA = {
  title: "t",
  summary: "s",
  hypothesis: "h",
  expectedOutcome: "e",
  measurement: "m",
  safetyPattern: "no-behaviour-change",
};

beforeEach(() => {
  vi.mocked(readGuard).mockReturnValue(undefined);
  vi.mocked(renderGuard).mockReturnValue([]);
});

describe("a harness idea's guard metric in its record", () => {
  it("renders the guard line directly after the hypothesis block", () => {
    vi.mocked(renderGuard).mockReturnValue([
      "guard-metric: evidenceAudit.wouldPassMissing",
    ]);
    const harness = {
      ...HARNESS,
      guardMetric: "evidenceAudit.wouldPassMissing",
    };

    const text = renderIdea("0099", "2026-11-29", { ...IDEA, harness });

    expect(text).toContain(
      "hypothesis-window: 7d\nguard-metric: evidenceAudit.wouldPassMissing\n---",
    );
    expect(renderGuard).toHaveBeenCalledWith(harness);
  });

  it("is read back with its guard, from the file's own keys", () => {
    vi.mocked(readGuard).mockImplementation((get) => ({
      guardMetric: get("guard-metric"),
    }));

    expect(parseIdea("docs/ideas/0099-a.md", TEXT).harness).toEqual({
      ...HARNESS,
      guardMetric: "evidenceAudit.wouldPassMissing",
    });
  });

  it("is read without a guard when it declares none, as an older idea always was", () => {
    expect(parseIdea("docs/ideas/0099-a.md", TEXT).harness).toEqual(HARNESS);
  });

  it("never reads a guard on an idea that is not a harness idea", () => {
    const plain = TEXT.replace("kind: harness\n", "");

    expect(parseIdea("docs/ideas/0099-a.md", plain).harness).toBeUndefined();
    expect(readGuard).not.toHaveBeenCalled();
  });
});
