import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply } from "../ledger/index.js";
import { briefFixture } from "./brief-support.js";
import { decideDefault, type DefaultInput } from "./default-rule.js";
import {
  briefDigest,
  parseVerdict,
  type Verdict,
  type Writer,
} from "./markers.js";
import { moneyScreenReason, screenedText } from "./money-screen.js";
import { advisorTakesNoDefault } from "./no-default-advisor.js";
import { challengerTextOf } from "./two-way-check.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("../ledger/index.js", () => ({ classifyDecisionReply: vi.fn() }));
vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseVerdict: vi.fn(),
  briefDigest: vi.fn(),
}));
vi.mock("./money-screen.js", () => ({
  moneyScreenReason: vi.fn(),
  screenedText: vi.fn(),
}));
vi.mock("./no-default-advisor.js", () => ({
  advisorTakesNoDefault: vi.fn(),
  NO_DEFAULT_ADVISOR_REASON: "the advisor decides it",
}));
vi.mock("./two-way-check.js", () => ({ challengerTextOf: vi.fn() }));
vi.mock("./two-way-route.js", () => ({ decisionRoute: vi.fn() }));

const ISSUE = 3754;
const AUTHOR = "decide-3754";
const POSTED = "2026-12-01T10:00:00.000Z";
const NOW = "2026-12-06T10:00:00.000Z";
const BODY = "the brief body";
const DIGEST = "a".repeat(64);
const SCREENED = "the question, the recommendation and the reversibility";
const COUNTER = "It costs $40 a month for every seat.";
const CLEAN = "The door is two-way and the cost is nil.";
const HOLD = "the money screen holds the brief's text, so the owner keeps it";
const ONE_WAY_WAIT =
  "the brief is labelled decision:one-way-wait, so it takes no default";
const NO_DEFAULT =
  "the brief names no default, so it is a one-way door and never defaults";
const CURRENT = "a challenger verdict on the current digest";
const STALE = "a challenger verdict on an older digest";
const UNREADABLE = '<!-- decision-verdict {"brief":3754,"door":"maybe"} -->';

interface Parsed {
  readonly writer: Writer;
  readonly verdict: Verdict;
}

const PASSED = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};

const READS: Record<string, Parsed> = {
  [CURRENT]: {
    writer: {
      role: "challenger",
      session: "challenge-3754",
      model: "claude-sonnet-5-5",
    },
    verdict: {
      brief: ISSUE,
      counterArgument: COUNTER,
      escalates: false,
      outsideProduct: false,
      digest: DIGEST,
      door: "two-way",
      tests: PASSED,
    },
  },
  [STALE]: {
    writer: {
      role: "challenger",
      session: "challenge-3754",
      model: "claude-sonnet-5-5",
    },
    verdict: {
      brief: ISSUE,
      counterArgument: COUNTER,
      escalates: false,
      outsideProduct: false,
      digest: "b".repeat(64),
      door: "two-way",
      tests: PASSED,
    },
  },
};

function brief(overrides: Parameters<typeof briefFixture>[0] = {}) {
  return {
    brief: briefFixture({
      question: "Which first?",
      recommendation: "A",
      default: { kind: "dated", option: "A", date: "2026-12-05" },
      ...overrides,
    }),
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
    reserved: [],
    verdicts: [],
    author: AUTHOR,
    twoWayOn: true,
    ...overrides,
  };
}

function twoWay() {
  vi.mocked(decisionRoute).mockReturnValue({
    route: "two-way",
    audited: "two-way",
    reasons: ["all four tests pass"],
  });
}

function advisorRoute() {
  vi.mocked(decisionRoute).mockReturnValue({
    route: "advisor",
    audited: "advisor",
    reasons: ["the brief touches no hard limit"],
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(classifyDecisionReply).mockReturnValue(undefined);
  vi.mocked(briefDigest).mockReturnValue(DIGEST);
  vi.mocked(parseVerdict).mockImplementation((body) => READS[body]);
  vi.mocked(screenedText).mockReturnValue(SCREENED);
  vi.mocked(moneyScreenReason).mockImplementation((text) =>
    text.includes("$") ? HOLD : undefined,
  );
  vi.mocked(challengerTextOf).mockReturnValue([]);
  vi.mocked(advisorTakesNoDefault).mockReturnValue(false);
  twoWay();
});

describe("decideDefault holds a default on the money screen with decision-default-money-screen on", () => {
  it("holds a two-way default when a counter-argument names money, with the charter matcher off", () => {
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);

    const outcome = decideDefault(input({ moneyScreenOn: true }));

    expect(outcome).toStrictEqual({ outcome: "one-way", reasons: [HOLD] });
  });

  it("holds an advisor-route default when a counter-argument names money, with the charter matcher on", () => {
    advisorRoute();
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);

    const outcome = decideDefault(
      input({ moneyScreenOn: true, charterOn: true }),
    );

    expect(outcome).toStrictEqual({ outcome: "one-way", reasons: [HOLD] });
  });

  it("takes the two-way default when no counter-argument names money", () => {
    vi.mocked(challengerTextOf).mockReturnValue([CLEAN]);

    const outcome = decideDefault(input({ moneyScreenOn: true }));

    expect(outcome).toStrictEqual({
      outcome: "default",
      option: "A",
      reasons: ["all four tests pass"],
    });
  });

  it("reads the question, the recommendation and the reversibility with the counter-argument as one text", () => {
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);

    decideDefault(input({ moneyScreenOn: true }));

    expect(moneyScreenReason).toHaveBeenCalledWith(`${SCREENED} ${COUNTER}`);
  });

  it("leaves a no-default brief as one-way with its own reason when only this flag is on", () => {
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);

    const outcome = decideDefault(
      input({
        moneyScreenOn: true,
        brief: brief({ default: { kind: "none" } }),
      }),
    );

    expect(outcome).toStrictEqual({
      outcome: "one-way",
      reasons: [NO_DEFAULT],
    });
    expect(moneyScreenReason).not.toHaveBeenCalled();
  });

  it("waits, naming the label, on a dated brief labelled decision:one-way-wait, and takes no default", () => {
    const outcome = decideDefault(
      input({ moneyScreenOn: true, oneWayWait: true }),
    );

    expect(outcome).toStrictEqual({ outcome: "wait", reasons: [ONE_WAY_WAIT] });
  });
});

describe("each advisor flag alone turns the money screen on for the default path", () => {
  it("holds a two-way default with decision-no-default-advisor alone on", () => {
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);

    const outcome = decideDefault(input({ noDefaultAdvisorOn: true }));

    expect(outcome).toStrictEqual({ outcome: "one-way", reasons: [HOLD] });
  });

  it("holds a two-way default with decision-doubt-to-advisor alone on", () => {
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);

    const outcome = decideDefault(input({ doubtOn: true }));

    expect(outcome).toStrictEqual({ outcome: "one-way", reasons: [HOLD] });
  });

  it("waits on a dated decision:one-way-wait brief with decision-no-default-advisor alone on", () => {
    const outcome = decideDefault(
      input({ noDefaultAdvisorOn: true, oneWayWait: true }),
    );

    expect(outcome).toStrictEqual({ outcome: "wait", reasons: [ONE_WAY_WAIT] });
  });
});

describe("the money screen reads the challenger text the way the routes read it", () => {
  it("passes only the verdicts on the brief's current digest, so a stale-digest verdict is left out", () => {
    decideDefault(input({ moneyScreenOn: true, verdicts: [CURRENT, STALE] }));

    expect(challengerTextOf).toHaveBeenCalledWith(
      expect.objectContaining({ verdicts: [CURRENT] }),
    );
  });

  it("passes the decision's author, so the author's own verdict is left out", () => {
    decideDefault(input({ moneyScreenOn: true, verdicts: [CURRENT] }));

    expect(challengerTextOf).toHaveBeenCalledWith(
      expect.objectContaining({ author: AUTHOR }),
    );
  });

  it("passes the verdict comments even while decision-unreadable-verdict is off", () => {
    decideDefault(input({ moneyScreenOn: true, verdicts: [UNREADABLE] }));

    expect(challengerTextOf).toHaveBeenCalledWith(
      expect.objectContaining({
        comments: [UNREADABLE],
        carriedUnreadable: [],
      }),
    );
  });

  it("gives a no-default brief's advisor check the counter-arguments too, with decision-no-default-advisor on", () => {
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);

    decideDefault(
      input({
        noDefaultAdvisorOn: true,
        brief: brief({ default: { kind: "none" } }),
      }),
    );

    expect(advisorTakesNoDefault).toHaveBeenCalledWith(
      expect.objectContaining({ screened: `${SCREENED} ${COUNTER}` }),
    );
  });
});

describe("with all three flags off, the default path changes nothing", () => {
  it("takes the two-way default although a counter-argument names money, and reads neither the challenger text nor the screen", () => {
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);

    const outcome = decideDefault(input());

    expect(outcome).toStrictEqual({
      outcome: "default",
      option: "A",
      reasons: ["all four tests pass"],
    });
    expect(challengerTextOf).not.toHaveBeenCalled();
    expect(moneyScreenReason).not.toHaveBeenCalled();
  });

  it("takes an advisor-route default with the charter matcher on although a counter-argument names money", () => {
    advisorRoute();
    vi.mocked(challengerTextOf).mockReturnValue([COUNTER]);

    const outcome = decideDefault(input({ charterOn: true }));

    expect(outcome).toStrictEqual({
      outcome: "default",
      option: "A",
      reasons: ["the brief touches no hard limit"],
    });
    expect(moneyScreenReason).not.toHaveBeenCalled();
  });

  it("takes a dated default although the brief is labelled decision:one-way-wait", () => {
    const outcome = decideDefault(input({ oneWayWait: true }));

    expect(outcome).toStrictEqual({
      outcome: "default",
      option: "A",
      reasons: ["all four tests pass"],
    });
  });
});
