import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import { decideDefault, type DefaultInput } from "./default-rule.js";
import { advisorTakesNoDefault } from "./no-default-advisor.js";
import { matchedText } from "./matched-text.js";
import { moneyScreenReason, screenedText } from "./money-screen.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("../ledger/index.js", () => ({
  classifyDecisionReply: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({
  matchedText: vi.fn(),
}));
vi.mock("./money-screen.js", () => ({
  moneyScreenReason: vi.fn(),
  screenedText: vi.fn(),
}));
vi.mock("./no-default-advisor.js", () => ({
  advisorTakesNoDefault: vi.fn(),
  NO_DEFAULT_ADVISOR_REASON: "the advisor decides it",
}));
vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseVerdict: vi.fn(),
  briefDigest: vi.fn(),
}));
vi.mock("./two-way-route.js", () => ({
  decisionRoute: vi.fn(),
}));

const ISSUE = 3268;
const AUTHOR = "decide-3268";
const POSTED = "2026-12-01T10:00:00.000Z";
const NOW = "2026-12-06T10:00:00.000Z";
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

function input(overrides: Partial<DefaultInput> = {}): DefaultInput {
  return {
    issue: ISSUE,
    now: NOW,
    postedAt: POSTED,
    body: BODY,
    brief: brief(),
    paused: false,
    comments: [],
    matched: undefined,
    reserved: ["product-scope", "architecture"],
    verdicts: [],
    author: AUTHOR,
    twoWayOn: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(matchedText).mockReturnValue(MATCHED);
  vi.mocked(screenedText).mockReturnValue(SCREENED);
  vi.mocked(decisionRoute).mockReturnValue({
    route: "one-way",
    audited: "one-way",
    reasons: ["the brief names no default"],
  });
});

describe("decideDefault screens the brief's text with decision-no-default-advisor on", () => {
  it("screens the decision body and its brief, so a money brief reaches the predicate as held text", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);

    decideDefault(input({ noDefaultAdvisorOn: true }));

    expect(screenedText).toHaveBeenNthCalledWith(
      1,
      BODY,
      expect.objectContaining({ reversibility: "Behind an off flag." }),
      true,
    );
    expect(advisorTakesNoDefault).toHaveBeenCalledWith(
      expect.objectContaining({ screened: SCREENED }),
    );
  });

  it("reads every option of a dated brief on its default recheck into the money screen", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "advisor",
      audited: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
    vi.mocked(moneyScreenReason).mockReturnValue(undefined);

    decideDefault(
      input({
        noDefaultAdvisorOn: true,
        charterOn: true,
        brief: brief({
          default: { kind: "dated", option: "A", date: "2026-12-01" },
        }),
      }),
    );

    expect(screenedText).toHaveBeenCalledWith(
      BODY,
      expect.objectContaining({ reversibility: "Behind an off flag." }),
      true,
    );
  });
});
