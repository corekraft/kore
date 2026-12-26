import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult } from "./brief.js";
import { advisorTakesDoubt, DOUBT_ADVISOR_REASON } from "./doubt-to-advisor.js";
import {
  advisorTakesNoDefault,
  NO_DEFAULT_ADVISOR_REASON,
} from "./no-default-advisor.js";
import { moneyScreenReason } from "./money-screen.js";
import {
  challengerTextOf,
  checkRoute,
  countedModels,
  type RouteInput,
} from "./two-way-check.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./doubt-to-advisor.js", () => ({
  advisorTakesDoubt: vi.fn(),
  DOUBT_ADVISOR_REASON: "the advisor decides it with a second challenger",
}));
vi.mock("./no-default-advisor.js", () => ({
  advisorTakesNoDefault: vi.fn(),
  NO_DEFAULT_ADVISOR_REASON: "the advisor decides it",
}));
vi.mock("./two-way-check.js", () => ({
  checkRoute: vi.fn(),
  countedModels: vi.fn(),
  challengerTextOf: vi.fn(),
}));
vi.mock("./money-screen.js", () => ({ moneyScreenReason: vi.fn() }));

const TEXT = "the question and the options";
const SCREENED = "the question, the recommendation and the reversibility";
const COMPUTED = {
  route: "one-way",
  reasons: ["a challenger escalates"],
} as const;

function brief(): BriefResult {
  return {
    brief: {
      question: "Which store holds the backups?",
      category: "architecture",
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
    },
  };
}

function input(overrides: Partial<RouteInput> = {}): RouteInput {
  return {
    brief: brief(),
    matched: undefined,
    reserved: ["architecture"],
    verdicts: [],
    issue: 3268,
    author: "decide-3268",
    charterOn: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkRoute).mockReturnValue({
    ...COMPUTED,
    reasons: [...COMPUTED.reasons],
  });
  vi.mocked(countedModels).mockReturnValue(["gpt-sonnet-5", "haiku-5-5"]);
  vi.mocked(challengerTextOf).mockReturnValue([]);
});

describe("decisionRoute with the doubt gate", () => {
  it("leaves the route as computed and reads no doubt predicate when no doubt gate is given", () => {
    const route = decisionRoute(input(), true);
    expect(route).toStrictEqual({
      route: "one-way",
      audited: "one-way",
      reasons: ["a challenger escalates"],
    });
    expect(advisorTakesDoubt).not.toHaveBeenCalled();
  });

  it("routes a doubted brief to the advisor with a second challenger, not to the owner", () => {
    vi.mocked(advisorTakesDoubt).mockReturnValue(true);
    const route = decisionRoute(input(), true, undefined, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
    });
    expect(route).toStrictEqual({
      route: "advisor",
      audited: "advisor",
      reasons: [DOUBT_ADVISOR_REASON, "a challenger escalates"],
      challenger: { avoidModels: ["gpt-sonnet-5", "haiku-5-5"] },
    });
  });

  it("says so in its reasons when no readable verdict names the first challenger's model", () => {
    vi.mocked(advisorTakesDoubt).mockReturnValue(true);
    vi.mocked(countedModels).mockReturnValue([]);
    const route = decisionRoute(input(), true, undefined, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
    });
    expect(route.reasons).toContain(
      "no readable verdict names the first challenger's model, so read it from its comment",
    );
    expect(route.challenger).toStrictEqual({ avoidModels: [] });
  });
});

describe("decisionRoute with the doubt gate, what the predicate reads", () => {
  it("reads the brief's category, the gate's text and its screened text, with the charter and readability, into the predicate", () => {
    vi.mocked(advisorTakesDoubt).mockReturnValue(false);
    decisionRoute(input(), true, undefined, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
    });
    expect(advisorTakesDoubt).toHaveBeenCalledWith({
      on: true,
      charterOn: true,
      readable: true,
      category: "architecture",
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
      zeroCostOn: false,
    });
  });

  it("keeps the owner route when the predicate says the owner keeps the brief", () => {
    vi.mocked(advisorTakesDoubt).mockReturnValue(false);
    expect(
      decisionRoute(input(), true, undefined, {
        on: true,
        parts: { question: "", other: [TEXT] },
        screened: SCREENED,
      }),
    ).toStrictEqual({
      route: "one-way",
      audited: "one-way",
      reasons: ["a challenger escalates"],
    });
  });

  it("does not consult the doubt predicate for a brief that is already two-way", () => {
    vi.mocked(checkRoute).mockReturnValue({
      route: "two-way",
      reasons: ["all four tests pass"],
    });
    const route = decisionRoute(input(), true, undefined, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
    });
    expect(route.route).toBe("two-way");
    expect(advisorTakesDoubt).not.toHaveBeenCalled();
  });

  it("marks a brief that cannot be read as not readable, so it stays one-way", () => {
    vi.mocked(advisorTakesDoubt).mockReturnValue(false);
    decisionRoute(
      input({ brief: { missing: [{ field: "question", reason: "absent" }] } }),
      true,
      undefined,
      { on: true, parts: { question: "", other: [TEXT] }, screened: SCREENED },
    );
    expect(advisorTakesDoubt).toHaveBeenCalledWith(
      expect.objectContaining({ readable: false }),
    );
  });
});

describe("decisionRoute with the doubt and no-default gates together", () => {
  it("routes a doubted no-default brief by the doubt route, so one brief takes one route", () => {
    vi.mocked(advisorTakesDoubt).mockReturnValue(true);
    vi.mocked(advisorTakesNoDefault).mockReturnValue(true);
    const route = decisionRoute(
      input(),
      true,
      { on: true, parts: { question: "", other: [TEXT] }, screened: SCREENED },
      { on: true, parts: { question: "", other: [TEXT] }, screened: SCREENED },
    );
    expect(route.reasons).toContain(DOUBT_ADVISOR_REASON);
    expect(route.challenger).toBeDefined();
    expect(advisorTakesNoDefault).not.toHaveBeenCalled();
  });

  it("falls to the no-default route for a no-default brief that is not doubted", () => {
    vi.mocked(advisorTakesDoubt).mockReturnValue(false);
    vi.mocked(advisorTakesNoDefault).mockReturnValue(true);
    const route = decisionRoute(
      input(),
      true,
      { on: true, parts: { question: "", other: [TEXT] }, screened: SCREENED },
      { on: true, parts: { question: "", other: [TEXT] }, screened: SCREENED },
    );
    expect(route).toStrictEqual({
      route: "advisor",
      audited: "advisor",
      reasons: [NO_DEFAULT_ADVISOR_REASON],
    });
  });

  it("reads the models of the counted challengers, so the second one differs from them", () => {
    vi.mocked(advisorTakesDoubt).mockReturnValue(true);
    decisionRoute(input({ verdicts: ["a", "b"] }), true, undefined, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
    });
    expect(countedModels).toHaveBeenCalledWith(
      expect.objectContaining({ verdicts: ["a", "b"], issue: 3268 }),
    );
  });
});

describe("decisionRoute screens a challenger's escalation text on the doubt route", () => {
  const ESCALATION = "This choice costs 40 a month for every seat.";

  beforeEach(() => {
    vi.mocked(challengerTextOf).mockReturnValue([ESCALATION]);
  });

  it("passes the challenger's text into the doubt predicate's screened text", () => {
    vi.mocked(advisorTakesDoubt).mockReturnValue(false);
    decisionRoute(input(), true, undefined, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
    });
    expect(advisorTakesDoubt).toHaveBeenCalledWith(
      expect.objectContaining({
        screened: `${SCREENED} ${ESCALATION}`,
        parts: { question: "", other: [TEXT] },
      }),
    );
  });

  it("keeps a doubted brief with the owner when the challenger's text is money, so the advisor does not take it", () => {
    vi.mocked(advisorTakesDoubt).mockImplementation(
      (routing) => !routing.screened.includes(ESCALATION),
    );
    const route = decisionRoute(input(), true, undefined, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
    });
    expect(route.route).toBe("one-way");
    expect(route.challenger).toBeUndefined();
  });

  it("passes the challenger's text into the no-default predicate too, so a no-default brief is screened the same way", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);
    decisionRoute(
      input(),
      true,
      { on: true, parts: { question: "", other: [TEXT] }, screened: SCREENED },
      { on: true, parts: { question: "", other: [TEXT] }, screened: SCREENED },
    );
    expect(advisorTakesNoDefault).toHaveBeenCalledWith(
      expect.objectContaining({ screened: `${SCREENED} ${ESCALATION}` }),
    );
  });

  it("runs the money screen on the challenger's text when the route is not the doubt route, so a money escalation stays with the owner", () => {
    vi.mocked(checkRoute).mockReturnValue({
      route: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
    vi.mocked(moneyScreenReason).mockReturnValue(
      "the money screen holds the brief's text, so the owner keeps it: money is the owner's (ADR 0222)",
    );
    const route = decisionRoute(input(), true, undefined, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
    });
    expect(moneyScreenReason).toHaveBeenCalledWith(
      `${SCREENED} ${ESCALATION}`,
      false,
    );
    expect(route.route).toBe("one-way");
  });
});
