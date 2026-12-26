import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import {
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
  PAUSED_LABEL,
} from "./answer-labels.js";
import { parseBrief } from "./brief.js";
import { DOUBT_ADVISOR_REASON } from "./doubt-to-advisor.js";
import { gatesOf, heldByOwner } from "./inbox-route-gates.js";
import { inboxItemOf, type OpenDecision } from "./inbox-route.js";
import { matchedParts } from "./matched-text.js";
import { matchedByParts } from "./matcher.js";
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
const DOUBT_GATE = { on: true, parts: MATCHED, screened: SCREENED };

function brief(): BriefResult {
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
        noExternalEffect: false,
        destroysNothing: true,
      },
      reversibility: "Behind an off flag.",
      unblocks: [3269],
      default: { kind: "dated", option: "A", date: "2026-12-10" },
    } as DecisionBrief,
  };
}

function decision(labels: readonly string[] = []): OpenDecision {
  return {
    issue: ISSUE,
    title: "Which store holds the backups?",
    opened: "2026-12-01",
    labels: [...labels],
    body: BODY,
    comments: [],
    unblocks: 1,
  };
}

const CHALLENGER = {
  route: "advisor",
  audited: "advisor",
  reasons: [DOUBT_ADVISOR_REASON],
  challenger: { avoidModels: ["haiku-5-5"] },
} as const;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseBrief).mockReturnValue(brief());
  vi.mocked(matchedParts).mockReturnValue(MATCHED);
  vi.mocked(matchedByParts).mockReturnValue(undefined);
  vi.mocked(gatesOf).mockReturnValue([undefined, DOUBT_GATE]);
  vi.mocked(heldByOwner).mockReturnValue(false);
  vi.mocked(decisionRoute).mockReturnValue(CHALLENGER);
});

describe("inboxItemOf with decision-doubt-to-advisor", () => {
  it("does not list a doubted brief to the owner, since the advisor decides it", () => {
    expect(
      inboxItemOf(decision(), true, true, false, false, true),
    ).toBeUndefined();
  });

  it("asks the gates for the doubt gate, and passes the gate it returns after the no-default slot", () => {
    inboxItemOf(decision(), true, true, false, false, true);

    expect(gatesOf).toHaveBeenCalledWith(
      expect.objectContaining({ labels: [] }),
      expect.anything(),
      {
        "decision-no-default-advisor": false,
        "decision-doubt-to-advisor": true,
      },
    );
    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({ charterOn: true }),
      true,
      undefined,
      DOUBT_GATE,
    );
  });

  it.each([ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL, PAUSED_LABEL])(
    "keeps a brief the owner holds with the owner, labelled %s",
    (label) => {
      vi.mocked(heldByOwner).mockReturnValue(true);
      vi.mocked(decisionRoute).mockReturnValue({
        route: "one-way",
        audited: "one-way",
        reasons: ["the owner holds it"],
      });

      const item = inboxItemOf(
        decision([label]),
        true,
        true,
        false,
        false,
        true,
      );

      expect(item?.route).toBe("one-way");
    },
  );

  it("passes no doubt gate when the flag is off, so the owner route is unchanged", () => {
    vi.mocked(gatesOf).mockReturnValue([]);
    vi.mocked(decisionRoute).mockReturnValue({
      route: "one-way",
      audited: "one-way",
      reasons: ["a challenger escalates"],
    });

    const item = inboxItemOf(decision(), true, true, false, false, false);

    expect(item?.route).toBe("one-way");
    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({ charterOn: true }),
      true,
    );
  });
});
