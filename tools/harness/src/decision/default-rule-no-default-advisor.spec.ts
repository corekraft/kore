import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import { decideDefault, type DefaultInput } from "./default-rule.js";
import {
  advisorTakesNoDefault,
  NO_DEFAULT_ADVISOR_REASON,
} from "./no-default-advisor.js";
import { matchedText } from "./matched-text.js";
import {
  MONEY_SCREEN_REASON,
  moneyScreenReason,
  screenedText,
} from "./money-screen.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("../ledger/index.js", () => ({
  classifyDecisionReply: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({
  matchedText: vi.fn(),
}));
vi.mock("./money-screen.js", () => ({
  MONEY_SCREEN_REASON: "the money screen keeps the brief with the owner",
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

describe("decideDefault with decision-no-default-advisor on", () => {
  it("reports a no-default brief the owner does not keep as advisor, with the reason the advisor decides it", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(true);

    expect(decideDefault(input({ noDefaultAdvisorOn: true }))).toEqual({
      outcome: "advisor",
      reasons: [NO_DEFAULT_ADVISOR_REASON],
    });
  });

  it("asks the routing predicate with the flag on, the brief's declared category and no-default, and the matched text", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(true);

    decideDefault(input({ noDefaultAdvisorOn: true }));

    expect(matchedText).toHaveBeenCalledWith(
      BODY,
      expect.objectContaining({ question: "Which store holds the backups?" }),
      true,
    );
    expect(advisorTakesNoDefault).toHaveBeenCalledWith({
      on: true,
      category: "product-scope",
      noDefault: true,
      text: MATCHED,
      screened: SCREENED,
    });
  });

  it("keeps the owner's one-way route for a no-default brief the owner keeps, and never defaults on it", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);

    const outcome = decideDefault(input({ noDefaultAdvisorOn: true }));

    expect(outcome).toEqual({
      outcome: "one-way",
      reasons: [
        "the brief names no default, so it is a one-way door and never defaults",
      ],
    });
  });

  it("never defaults a no-default brief, even when the routing predicate says advisor", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(true);

    expect(decideDefault(input({ noDefaultAdvisorOn: true })).outcome).not.toBe(
      "default",
    );
  });

  it("reads the routing predicate only for a no-default brief, so a dated default is untouched", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(true);

    decideDefault(
      input({
        noDefaultAdvisorOn: true,
        brief: brief({
          default: { kind: "dated", option: "A", date: "2026-11-01" },
        }),
      }),
    );

    expect(advisorTakesNoDefault).not.toHaveBeenCalled();
  });

  it("keeps a brief the owner has put one-way-wait with the owner: the predicate is off, so it never reports advisor", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);

    const outcome = decideDefault(
      input({ noDefaultAdvisorOn: true, oneWayWait: true }),
    );

    expect(advisorTakesNoDefault).toHaveBeenCalledWith(
      expect.objectContaining({ on: false }),
    );
    expect(outcome.outcome).toBe("one-way");
  });
});

describe("decideDefault with decision-no-default-advisor off", () => {
  it("passes on: false to the routing predicate and keeps the one-way route", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);

    const outcome = decideDefault(input());

    expect(advisorTakesNoDefault).toHaveBeenCalledWith(
      expect.objectContaining({ on: false }),
    );
    expect(outcome).toEqual({
      outcome: "one-way",
      reasons: [
        "the brief names no default, so it is a one-way door and never defaults",
      ],
    });
  });
});

describe("decideDefault keeps a money brief with the owner when the screen holds it", () => {
  it("is one-way, not an advisor wait, when the screen holds a no-default brief the charter check would send to the advisor", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);
    vi.mocked(moneyScreenReason).mockReturnValue(MONEY_SCREEN_REASON);

    expect(
      decideDefault(input({ noDefaultAdvisorOn: true, charterOn: true })),
    ).toEqual({ outcome: "one-way", reasons: [MONEY_SCREEN_REASON] });
  });

  it("is one-way, not a default, for a dated brief the screen holds that the check would send to the advisor", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "advisor",
      audited: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
    vi.mocked(moneyScreenReason).mockReturnValue(MONEY_SCREEN_REASON);

    expect(
      decideDefault(
        input({
          noDefaultAdvisorOn: true,
          charterOn: true,
          brief: brief({
            default: { kind: "dated", option: "A", date: "2026-12-01" },
          }),
        }),
      ),
    ).toEqual({ outcome: "one-way", reasons: [MONEY_SCREEN_REASON] });
  });

  it("holds a no-default brief the screen holds when only the doubt flag is on", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);
    vi.mocked(moneyScreenReason).mockReturnValue(MONEY_SCREEN_REASON);

    expect(decideDefault(input({ doubtOn: true, charterOn: true }))).toEqual({
      outcome: "one-way",
      reasons: [MONEY_SCREEN_REASON],
    });
  });

  it("still defaults a dated brief the screen does not hold, as before", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "advisor",
      audited: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
    vi.mocked(moneyScreenReason).mockReturnValue(undefined);

    expect(
      decideDefault(
        input({
          noDefaultAdvisorOn: true,
          charterOn: true,
          brief: brief({
            default: { kind: "dated", option: "A", date: "2026-12-01" },
          }),
        }),
      ).outcome,
    ).toBe("default");
  });

  it("reads the money screen only with the flag on, so the flag off route is as on main", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);

    decideDefault(input({ charterOn: true }));

    expect(moneyScreenReason).not.toHaveBeenCalled();
  });
});

describe("decideDefault never defaults or waits on a money brief the owner already holds", () => {
  const DATED = {
    default: { kind: "dated" as const, option: "A", date: "2026-12-01" },
  };

  it("is one-way, not a default, for a dated money brief labelled one-way-wait by its first run", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "advisor",
      audited: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
    vi.mocked(moneyScreenReason).mockReturnValue(MONEY_SCREEN_REASON);

    expect(
      decideDefault(
        input({
          noDefaultAdvisorOn: true,
          charterOn: true,
          oneWayWait: true,
          brief: brief(DATED),
        }),
      ),
    ).toEqual({ outcome: "one-way", reasons: [MONEY_SCREEN_REASON] });
  });

  it("is one-way, not an advisor wait, for a no-default money brief labelled one-way-wait by its first run", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);
    vi.mocked(moneyScreenReason).mockReturnValue(MONEY_SCREEN_REASON);

    expect(
      decideDefault(
        input({ noDefaultAdvisorOn: true, charterOn: true, oneWayWait: true }),
      ),
    ).toEqual({ outcome: "one-way", reasons: [MONEY_SCREEN_REASON] });
  });

  it("takes the default of a dated money brief as on main when both flags are off", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "advisor",
      audited: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
    vi.mocked(moneyScreenReason).mockReturnValue(MONEY_SCREEN_REASON);

    const outcome = decideDefault(
      input({ charterOn: true, brief: brief(DATED) }),
    );

    expect(outcome.outcome).toBe("default");
    expect(moneyScreenReason).not.toHaveBeenCalled();
  });
});

describe("decideDefault screens the brief's text with decision-no-default-advisor on", () => {
  it("screens the decision body and its brief, so a money brief reaches the predicate as held text", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);

    decideDefault(input({ noDefaultAdvisorOn: true }));

    expect(screenedText).toHaveBeenCalledWith(
      BODY,
      expect.objectContaining({ reversibility: "Behind an off flag." }),
    );
  });
});
