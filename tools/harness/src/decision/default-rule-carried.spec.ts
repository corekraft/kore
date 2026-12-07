import { beforeEach, describe, expect, it, vi } from "vitest";
import { decideDefault, type DefaultInput } from "./default-rule.js";
import { repliesSince } from "./default-replies.js";
import { briefDigest, parseVerdict } from "./markers.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./default-replies.js", () => ({ repliesSince: vi.fn() }));
vi.mock("./default-screen.js", () => ({
  screenOn: vi.fn(),
  screenedFor: vi.fn(),
  screenHold: vi.fn(),
}));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
}));
vi.mock("./two-way-route.js", () => ({ decisionRoute: vi.fn() }));
vi.mock("./no-default-advisor.js", () => ({
  advisorTakesNoDefault: vi.fn(() => false),
  NO_DEFAULT_ADVISOR_REASON: "the advisor decides it",
}));

const ISSUE = 2263;
const TESTS = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};

function input(overrides: Partial<DefaultInput> = {}): DefaultInput {
  return {
    issue: ISSUE,
    now: "2026-11-30T10:00:01.000Z",
    postedAt: "2026-11-29T10:00:00.000Z",
    body: "brief body",
    brief: {
      brief: {
        question: "Which store holds the backups?",
        category: "architecture",
        options: ["A", "B"],
        evidence: ["#2222"],
        recommendation: "A",
        tests: TESTS,
        reversibility: "Behind an off flag.",
        unblocks: [2264],
        default: { kind: "dated", option: "A", date: "2026-11-20" },
      },
    },
    paused: false,
    comments: [],
    matched: undefined,
    reserved: ["architecture"],
    verdicts: [],
    author: "decide-2263",
    twoWayOn: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repliesSince).mockReturnValue([]);
  vi.mocked(briefDigest).mockReturnValue("current");
  vi.mocked(decisionRoute).mockReturnValue({
    route: "two-way",
    audited: "two-way",
    reasons: [],
  });
});

describe("a round carried to a brief", () => {
  it("is what the due decision is rechecked on, naming the brief it was given on", () => {
    const carried = { from: 9, verdicts: ["carried verdict"] };

    const outcome = decideDefault(input({ carried }));

    expect(outcome.outcome).toBe("default");
    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        verdicts: ["carried verdict"],
        carriedFrom: 9,
        issue: ISSUE,
      }),
      true,
    );
  });

  it("never says its verdicts no longer cover the brief", () => {
    vi.mocked(parseVerdict).mockReturnValue({
      writer: { role: "challenger", session: "challenge-2263", model: "m" },
      verdict: {
        brief: ISSUE,
        counterArgument: "The flag still ships the dead path.",
        escalates: false,
        outsideProduct: false,
        digest: "old",
        door: "two-way",
        tests: TESTS,
      },
    });
    vi.mocked(decisionRoute).mockReturnValue({
      route: "one-way",
      audited: "one-way",
      reasons: ["a challenger says one-way"],
    });

    const outcome = decideDefault(
      input({
        verdicts: ["stale verdict"],
        carried: { from: ISSUE, verdicts: ["stale verdict"] },
      }),
    );

    expect(outcome.reasons).toEqual(["a challenger says one-way"]);
  });
});
