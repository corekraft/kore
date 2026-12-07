import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import {
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
  PAUSED_LABEL,
} from "./answer-labels.js";
import { parseBrief } from "./brief.js";
import { inboxItemOf, type OpenDecision } from "./inbox-route.js";
import { matchedText } from "./matched-text.js";
import { screenedText } from "./money-screen.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./brief.js", () => ({
  parseBrief: vi.fn(),
}));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({ matchedText: vi.fn() }));
vi.mock("./matcher.js", () => ({ matchedBy: vi.fn() }));
vi.mock("./money-screen.js", () => ({ screenedText: vi.fn() }));
vi.mock("./two-way-route.js", () => ({
  decisionRoute: vi.fn(),
}));

const ISSUE = 3268;
const BODY = "the brief body";
const MATCHED = "the question and the options";
const SCREENED = "the question, the recommendation and the reversibility";

function brief(overrides: Partial<DecisionBrief> = {}): BriefResult {
  return {
    brief: {
      question: "Which store holds the backups?",
      category: "product-scope",
      options: ["A", "B"],
      evidence: ["#2222"],
      recommendation: "A",
      tests: {
        flagOrNoChange: true,
        revertable: true,
        noExternalEffect: true,
        destroysNothing: true,
      },
      reversibility: "Behind an off flag.",
      unblocks: [3269],
      default: { kind: "none" },
      ...overrides,
    },
  };
}

function decision(): OpenDecision {
  return {
    issue: ISSUE,
    title: "Decision: which store holds the backups?",
    opened: "2026-12-01",
    labels: [],
    body: BODY,
    comments: [],
    unblocks: 1,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseBrief).mockReturnValue(brief());
  vi.mocked(matchedText).mockReturnValue(MATCHED);
  vi.mocked(screenedText).mockReturnValue(SCREENED);
  vi.mocked(decisionRoute).mockReturnValue({
    route: "one-way",
    audited: "one-way",
    reasons: ["the brief names no default"],
  });
});

describe("inboxItemOf with decision-no-default-advisor on", () => {
  it("routes the brief with the no-default gate on and its matched text", () => {
    inboxItemOf(decision(), true, false, false, true);

    expect(matchedText).toHaveBeenCalledWith(
      BODY,
      expect.objectContaining({ question: "Which store holds the backups?" }),
      true,
    );
    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({ brief: brief() }),
      true,
      { on: true, text: MATCHED, screened: SCREENED },
    );
  });

  it("screens the brief's whole text, with the reversibility and tried lines, into the gate's screened field", () => {
    inboxItemOf(decision(), true, false, false, true);

    expect(screenedText).toHaveBeenCalledWith(
      BODY,
      expect.objectContaining({ reversibility: "Behind an off flag." }),
    );
  });

  it("leaves a no-default brief off the owner's inbox when the route is advisor", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "advisor",
      audited: "advisor",
      reasons: ["the brief names no default and touches no hard limit"],
    });

    expect(inboxItemOf(decision(), true, false, false, true)).toBeUndefined();
  });

  it("still lists a no-default brief the owner keeps, as one-way", () => {
    expect(inboxItemOf(decision(), true, false, false, true)).toEqual({
      route: "one-way",
      issue: ISSUE,
      title: "Decision: which store holds the backups?",
      opened: "2026-12-01",
      unblocks: 1,
      counter: { kind: "none" },
    });
  });
});

describe("inboxItemOf keeps a held or paused brief with the owner", () => {
  it.each([ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL, PAUSED_LABEL])(
    "passes no gate to the router for a brief labelled %s, so the owner's hold or question stands",
    (label) => {
      inboxItemOf({ ...decision(), labels: [label] }, true, false, false, true);

      expect(decisionRoute).toHaveBeenCalledWith(expect.anything(), true);
    },
  );
});

describe("inboxItemOf with decision-no-default-advisor off", () => {
  it("calls the router with no gate, so the route and the listing are as before", () => {
    const item = inboxItemOf(decision(), true);

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({ brief: brief() }),
      true,
    );
    expect(item?.route).toBe("one-way");
  });
});
