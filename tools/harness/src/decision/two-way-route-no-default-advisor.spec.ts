import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import {
  advisorTakesNoDefault,
  NO_DEFAULT_ADVISOR_REASON,
} from "./no-default-advisor.js";
import { checkRoute, type RouteInput } from "./two-way-check.js";
import { decisionRoute } from "./two-way-route.js";
import { moneyScreenReason } from "./money-screen.js";

const MONEY_SCREEN_REASON = "the money screen keeps the brief with the owner";

vi.mock("./two-way-check.js", () => ({
  challengerTextOf: () => [],
  checkRoute: vi.fn(),
}));
vi.mock("./no-default-advisor.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./no-default-advisor.js")>()),
  advisorTakesNoDefault: vi.fn(),
}));
vi.mock("./money-screen.js", () => ({
  MONEY_SCREEN_REASON: "the money screen keeps the brief with the owner",
  moneyScreenHolds: vi.fn(),
  moneyScreenReason: vi.fn(),
}));

const TEXT = "the question and the options";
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

function routeInput(overrides: Partial<RouteInput> = {}): RouteInput {
  return {
    brief: brief(),
    matched: undefined,
    reserved: ["product-scope", "architecture"],
    verdicts: [],
    issue: 3268,
    author: "decide-3268",
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkRoute).mockReturnValue({
    route: "one-way",
    reasons: ["the brief names no default"],
  });
  vi.mocked(advisorTakesNoDefault).mockReturnValue(false);
});

describe("decisionRoute with a no-default gate", () => {
  it("routes a one-way no-default brief the predicate gives the advisor as advisor, with its reason", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(true);

    expect(
      decisionRoute(routeInput(), true, {
        on: true,
        parts: { question: "", other: [TEXT] },
        screened: SCREENED,
      }),
    ).toEqual({
      route: "advisor",
      audited: "advisor",
      reasons: [NO_DEFAULT_ADVISOR_REASON],
    });
    expect(advisorTakesNoDefault).toHaveBeenCalledWith({
      on: true,
      category: "product-scope",
      noDefault: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
      zeroCostOn: false,
    });
  });

  it("hands the screened text to the predicate as its own field, apart from the matcher text", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);

    decisionRoute(routeInput(), true, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
    });

    expect(advisorTakesNoDefault).toHaveBeenCalledWith(
      expect.objectContaining({
        parts: { question: "", other: [TEXT] },
        screened: SCREENED,
      }),
    );
  });

  it("keeps the computed one-way route when the predicate keeps the brief with the owner", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);

    expect(
      decisionRoute(routeInput(), true, {
        on: true,
        parts: { question: "", other: [TEXT] },
        screened: SCREENED,
      }),
    ).toEqual({
      route: "one-way",
      audited: "one-way",
      reasons: ["the brief names no default"],
    });
  });

  it("passes noDefault false for a dated brief, so a dated brief never takes the advisor route", () => {
    vi.mocked(checkRoute).mockReturnValue({
      route: "one-way",
      reasons: ["a challenger says one-way"],
    });

    decisionRoute(
      routeInput({
        brief: brief({
          default: { kind: "dated", option: "A", date: "2026-12-20" },
        }),
      }),
      true,
      { on: true, parts: { question: "", other: [TEXT] }, screened: SCREENED },
    );

    expect(advisorTakesNoDefault).toHaveBeenCalledWith(
      expect.objectContaining({ noDefault: false }),
    );
  });
});

describe("decisionRoute reads no predicate when no brief can take the advisor route", () => {
  it("leaves a two-way route untouched and reads no predicate", () => {
    vi.mocked(checkRoute).mockReturnValue({
      route: "two-way",
      reasons: ["all four tests pass"],
    });

    expect(
      decisionRoute(routeInput(), true, {
        on: true,
        parts: { question: "", other: [TEXT] },
        screened: SCREENED,
      }),
    ).toEqual({
      route: "two-way",
      audited: "two-way",
      reasons: ["all four tests pass"],
    });
    expect(advisorTakesNoDefault).not.toHaveBeenCalled();
  });

  it("reads no predicate for a brief that is unreadable or absent", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(true);

    decisionRoute(routeInput({ brief: undefined }), true, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: SCREENED,
    });
    decisionRoute(
      routeInput({
        brief: { missing: [{ field: "default", reason: "is absent" }] },
      }),
      true,
      { on: true, parts: { question: "", other: [TEXT] }, screened: SCREENED },
    );

    expect(advisorTakesNoDefault).not.toHaveBeenCalled();
  });

  it("reads no predicate without a gate, as before", () => {
    vi.mocked(advisorTakesNoDefault).mockReturnValue(true);

    expect(decisionRoute(routeInput(), true)).toEqual({
      route: "one-way",
      audited: "one-way",
      reasons: ["the brief names no default"],
    });
    expect(advisorTakesNoDefault).not.toHaveBeenCalled();
  });
});

describe("decisionRoute with the money screen on a brief the check routes to the advisor", () => {
  beforeEach(() => {
    vi.mocked(checkRoute).mockReturnValue({
      route: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
    vi.mocked(moneyScreenReason).mockImplementation((text) =>
      text.includes("invoice") ? MONEY_SCREEN_REASON : undefined,
    );
  });

  it("hands the gate's screened text to the money screen", () => {
    decisionRoute(routeInput(), true, {
      on: true,
      parts: { question: "", other: [TEXT] },
      screened: "Pay the invoice before Friday.",
    });
    expect(moneyScreenReason).toHaveBeenCalledWith(
      "Pay the invoice before Friday.",
      false,
    );
  });

  it("keeps the brief with the owner as one-way when the screened text names money", () => {
    expect(
      decisionRoute(routeInput(), true, {
        on: true,
        parts: { question: "", other: [TEXT] },
        screened: "Pay the invoice before Friday.",
      }),
    ).toEqual({
      route: "one-way",
      audited: "one-way",
      reasons: ["the brief touches no hard limit", MONEY_SCREEN_REASON],
    });
  });

  it("keeps the brief with the owner the same way when a doubt gate carries the money text", () => {
    expect(
      decisionRoute(routeInput(), true, undefined, {
        on: true,
        parts: { question: "", other: [TEXT] },
        screened: "Pay the invoice before Friday.",
      }),
    ).toMatchObject({ route: "one-way", audited: "one-way" });
  });

  it("leaves the advisor route alone when the screened text names no money", () => {
    expect(
      decisionRoute(routeInput(), true, {
        on: true,
        parts: { question: "", other: [TEXT] },
        screened: SCREENED,
      }),
    ).toEqual({
      route: "advisor",
      audited: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
  });

  it("leaves the advisor route alone when no gate is passed, so the flags off stay as on main", () => {
    expect(decisionRoute(routeInput(), true)).toEqual({
      route: "advisor",
      audited: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
  });
});

describe("decisionRoute with a held gate, which is off but still screens", () => {
  beforeEach(() => {
    vi.mocked(checkRoute).mockReturnValue({
      route: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
    vi.mocked(moneyScreenReason).mockImplementation((text) =>
      text.includes("invoice") ? MONEY_SCREEN_REASON : undefined,
    );
  });

  it("keeps a held money brief one-way, because the screen still reads its text behind an off gate", () => {
    expect(
      decisionRoute(routeInput(), true, {
        on: false,
        parts: { question: "", other: [TEXT] },
        screened: "Pay the invoice before Friday.",
      }),
    ).toEqual({
      route: "one-way",
      audited: "one-way",
      reasons: ["the brief touches no hard limit", MONEY_SCREEN_REASON],
    });
  });

  it("leaves a held brief on the advisor route when its screened text names no money", () => {
    expect(
      decisionRoute(routeInput(), true, {
        on: false,
        parts: { question: "", other: [TEXT] },
        screened: SCREENED,
      }),
    ).toEqual({
      route: "advisor",
      audited: "advisor",
      reasons: ["the brief touches no hard limit"],
    });
  });
});
