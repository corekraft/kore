import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import { decideDefault, type DefaultInput } from "./default-rule.js";
import { repliesSince } from "./default-replies.js";
import { screenedFor } from "./default-screen.js";
import {
  advisorTakesNoDefault,
  NO_DEFAULT_ADVISOR_REASON,
} from "./no-default-advisor.js";
import { matchedParts } from "./matched-text.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./default-replies.js", () => ({ repliesSince: vi.fn() }));
vi.mock("./default-screen.js", () => ({
  screenOn: vi.fn(),
  screenedFor: vi.fn(),
  screenHold: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({
  matchedParts: vi.fn(),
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
const MATCHED = { question: "the question", other: ["and the options"] };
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
  vi.mocked(matchedParts).mockReturnValue(MATCHED);
  vi.mocked(repliesSince).mockReturnValue([]);
  vi.mocked(screenedFor).mockReturnValue(SCREENED);
  vi.mocked(decisionRoute).mockReturnValue({
    route: "one-way",
    audited: "one-way",
    reasons: ["the brief names no default"],
  });
});

describe("decideDefault with decision-keep-money-only on", () => {
  const ON = { noDefaultAdvisorOn: true, charterOn: true, moneyOnlyOn: true };

  beforeEach(() => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(true);
  });

  it("asks for a second challenger on a no-default brief that the router says is newly released", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "advisor",
      audited: "advisor",
      reasons: ["newly released"],
      challenger: { avoidModels: ["claude-sonnet-5-5"] },
    });

    expect(decideDefault(input(ON))).toEqual({
      outcome: "advisor-challenger",
      reasons: ["newly released"],
      avoidModels: ["claude-sonnet-5-5"],
    });
    expect(decisionRoute).toHaveBeenCalledWith(expect.anything(), true, {
      on: true,
      parts: MATCHED,
      screened: SCREENED,
      moneyOnly: true,
    });
  });

  it("gives the advisor alone a brief that the router does not call newly released", () => {
    expect(decideDefault(input(ON))).toEqual({
      outcome: "advisor",
      reasons: [NO_DEFAULT_ADVISOR_REASON],
    });
  });

  it("changes nothing when the charter matcher is off", () => {
    decideDefault(input({ ...ON, charterOn: false }));

    expect(advisorTakesNoDefault).toHaveBeenCalledWith({
      on: true,
      category: "product-scope",
      noDefault: true,
      parts: MATCHED,
      screened: SCREENED,
      zeroCostOn: false,
    });
    expect(decisionRoute).not.toHaveBeenCalled();
  });

  it("hands the money-only rule to the doubt gate", () => {
    decideDefault(input({ doubtOn: true, charterOn: true, moneyOnlyOn: true }));

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.anything(),
      true,
      undefined,
      { on: true, parts: MATCHED, screened: SCREENED, moneyOnly: true },
    );
  });
});
