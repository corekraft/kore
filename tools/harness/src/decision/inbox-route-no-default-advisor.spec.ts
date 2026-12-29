import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import {
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
  PAUSED_LABEL,
} from "./answer-labels.js";
import { parseBrief } from "./brief.js";
import { gatesOf, heldByOwner } from "./inbox-route-gates.js";
import { inboxItemOf, type OpenDecision } from "./inbox-route.js";
import { matchedParts } from "./matched-text.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./brief.js", () => ({
  parseBrief: vi.fn(),
}));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({ matchedParts: vi.fn() }));
vi.mock("./matcher.js", () => ({ matchedByParts: vi.fn() }));
vi.mock("./inbox-route-gates.js", () => ({
  gatesOf: vi.fn(),
  heldByOwner: vi.fn(),
}));
vi.mock("./two-way-route.js", () => ({
  decisionRoute: vi.fn(),
}));

const ISSUE = 3268;
const BODY = "the brief body";
const MATCHED = { question: "", other: ["the question and the options"] };
const SCREENED = "the question, the recommendation and the reversibility";
const NO_DEFAULT_GATE = { on: true, parts: MATCHED, screened: SCREENED };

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
  vi.mocked(matchedParts).mockReturnValue(MATCHED);
  vi.mocked(gatesOf).mockReturnValue([NO_DEFAULT_GATE]);
  vi.mocked(heldByOwner).mockReturnValue(false);
  vi.mocked(decisionRoute).mockReturnValue({
    route: "one-way",
    audited: "one-way",
    reasons: ["the brief names no default"],
  });
});

describe("inboxItemOf with decision-no-default-advisor on", () => {
  it("asks the gates for the no-default gate only, and passes the gate it returns to the router", () => {
    inboxItemOf(decision(), true, false, false, true);

    expect(gatesOf).toHaveBeenCalledWith(
      expect.objectContaining({ labels: [] }),
      brief(),
      {
        "decision-no-default-advisor": true,
        "decision-doubt-to-advisor": undefined,
      },
    );
    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({ brief: brief() }),
      true,
      NO_DEFAULT_GATE,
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
    "asks the gates about a brief labelled %s with its labels, so the gates can still screen it",
    (label) => {
      vi.mocked(heldByOwner).mockReturnValue(true);

      inboxItemOf({ ...decision(), labels: [label] }, true, false, false, true);

      expect(gatesOf).toHaveBeenCalledWith(
        expect.objectContaining({ labels: [label] }),
        expect.anything(),
        {
          "decision-no-default-advisor": true,
          "decision-doubt-to-advisor": undefined,
        },
      );
      expect(decisionRoute).toHaveBeenCalledWith(
        expect.anything(),
        true,
        NO_DEFAULT_GATE,
      );
    },
  );
});

describe("inboxItemOf with decision-no-default-advisor off", () => {
  it("calls the router with no gate, so the route and the listing are as before", () => {
    vi.mocked(gatesOf).mockReturnValue([]);

    const item = inboxItemOf(decision(), true);

    expect(gatesOf).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      "decision-no-default-advisor": undefined,
      "decision-doubt-to-advisor": undefined,
    });
    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({ brief: brief() }),
      true,
    );
    expect(item?.route).toBe("one-way");
  });
});

describe("inboxItemOf with decision-keep-money-only on", () => {
  it.each([
    [true, true],
    [false, false],
  ])(
    "with the charter matcher %s, hands the gates the money-only rule as %s",
    (charterOn, expected) => {
      inboxItemOf(decision(), true, charterOn, false, true, false, true);

      expect(gatesOf).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        {
          "decision-no-default-advisor": true,
          "decision-doubt-to-advisor": false,
          "decision-keep-money-only": expected,
        },
      );
    },
  );
});
