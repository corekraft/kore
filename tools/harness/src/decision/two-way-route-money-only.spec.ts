import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  advisorTakesNoDefault,
  MONEY_ONLY_ADVISOR_REASON,
  NO_DEFAULT_ADVISOR_REASON,
  releasedByMoneyOnly,
} from "./no-default-advisor.js";
import { advisorTakesDoubt } from "./doubt-to-advisor.js";
import { checkRoute, countedModels, type RouteInput } from "./two-way-check.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./two-way-check.js", () => ({
  challengerTextOf: () => [],
  checkRoute: vi.fn(),
  countedModels: vi.fn(),
}));
vi.mock("./no-default-advisor.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./no-default-advisor.js")>()),
  advisorTakesNoDefault: vi.fn(),
  releasedByMoneyOnly: vi.fn(),
}));
vi.mock("./doubt-to-advisor.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./doubt-to-advisor.js")>()),
  advisorTakesDoubt: vi.fn(),
}));
vi.mock("./money-screen.js", () => ({ moneyScreenReason: vi.fn() }));

const GATE = {
  on: true,
  parts: { question: "", other: ["T"] },
  screened: "S",
  moneyOnly: true,
};
const INPUT: RouteInput = {
  brief: {
    brief: {
      question: "Which token?",
      category: "other-reserved",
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
  },
  matched: undefined,
  reserved: [],
  verdicts: [],
  issue: 3268,
  author: "decide-3268",
  charterOn: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(advisorTakesNoDefault).mockReturnValue(true);
  vi.mocked(countedModels).mockReturnValue(["claude-sonnet-5-5"]);
});

describe("decisionRoute with decision-keep-money-only on", () => {
  it.each(["one-way", "advisor"] as const)(
    "asks for a second challenger on a newly released no-default brief that the check routes %s",
    (route) => {
      vi.mocked(checkRoute).mockReturnValue({ route, reasons: ["why"] });
      vi.mocked(releasedByMoneyOnly).mockReturnValue(true);

      expect(decisionRoute(INPUT, true, GATE)).toEqual({
        route: "advisor",
        audited: "advisor",
        reasons: [MONEY_ONLY_ADVISOR_REASON, "why"],
        challenger: { avoidModels: ["claude-sonnet-5-5"] },
      });
      expect(releasedByMoneyOnly).toHaveBeenCalledWith({
        category: "other-reserved",
        parts: { question: "", other: ["T"] },
        screened: "S",
        moneyOnly: true,
        zeroCostOn: false,
      });
    },
  );

  it("asks for no second challenger on a brief that today's rule already releases", () => {
    vi.mocked(checkRoute).mockReturnValue({ route: "one-way", reasons: [] });
    vi.mocked(releasedByMoneyOnly).mockReturnValue(false);

    expect(decisionRoute(INPUT, true, GATE)).toEqual({
      route: "advisor",
      audited: "advisor",
      reasons: [NO_DEFAULT_ADVISOR_REASON],
    });
  });

  it("gives a newly released brief no advisor route when the gate does not take it", () => {
    vi.mocked(checkRoute).mockReturnValue({ route: "one-way", reasons: [] });
    vi.mocked(releasedByMoneyOnly).mockReturnValue(true);
    vi.mocked(advisorTakesNoDefault).mockReturnValue(false);

    expect(decisionRoute(INPUT, true, GATE).route).toBe("one-way");
  });

  it("hands the rule to the doubt route", () => {
    vi.mocked(checkRoute).mockReturnValue({ route: "one-way", reasons: [] });
    vi.mocked(advisorTakesDoubt).mockReturnValue(true);

    decisionRoute(INPUT, true, undefined, GATE);

    expect(advisorTakesDoubt).toHaveBeenCalledWith(
      expect.objectContaining({ moneyOnly: true }),
    );
  });
});
