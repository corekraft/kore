import { beforeEach, describe, expect, it, vi } from "vitest";
import { briefFixture } from "./brief-support.js";
import { decideDefault, type DefaultInput } from "./default-rule.js";
import { repliesSince } from "./default-replies.js";
import { screenedFor, screenHold, screenOn } from "./default-screen.js";
import { matchedParts } from "./matched-text.js";
import {
  briefDigest,
  parseVerdict,
  type Verdict,
  type Writer,
} from "./markers.js";
import { advisorTakesNoDefault } from "./no-default-advisor.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./default-replies.js", () => ({ repliesSince: vi.fn() }));
vi.mock("./default-screen.js", () => ({
  screenOn: vi.fn(),
  screenedFor: vi.fn(),
  screenHold: vi.fn(),
  plainScreenOf: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({ matchedParts: vi.fn() }));
vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseVerdict: vi.fn(),
  briefDigest: vi.fn(),
}));
vi.mock("./no-default-advisor.js", () => ({
  advisorTakesNoDefault: vi.fn(),
  NO_DEFAULT_ADVISOR_REASON: "the advisor decides it",
}));
vi.mock("./two-way-route.js", () => ({ decisionRoute: vi.fn() }));

const ISSUE = 3754;
const AUTHOR = "decide-3754";
const POSTED = "2026-12-01T10:00:00.000Z";
const NOW = "2026-12-06T10:00:00.000Z";
const BODY = "the brief body";
const DIGEST = "a".repeat(64);
const MATCHED = { question: "", other: ["the question and the options"] };
const SCREENED_TEXT =
  "the question, the recommendation, and a counter-argument";
const HOLD = "the money screen holds the brief's text, so the owner keeps it";
const ONE_WAY_WAIT =
  "the brief is labelled decision:one-way-wait, so it takes no default";
const NO_DEFAULT =
  "the brief names no default, so it is a one-way door and never defaults";
const CURRENT = "a challenger verdict on the current digest";
const STALE = "a challenger verdict on an older digest";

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

const WRITER: Writer = {
  role: "challenger",
  session: "challenge-3754",
  model: "claude-sonnet-5-5",
};

const READS: Record<string, Parsed> = {
  [CURRENT]: {
    writer: WRITER,
    verdict: {
      brief: ISSUE,
      counterArgument: "It costs $40.",
      escalates: false,
      outsideProduct: false,
      digest: DIGEST,
      door: "two-way",
      tests: PASSED,
    },
  },
  [STALE]: {
    writer: WRITER,
    verdict: {
      brief: ISSUE,
      counterArgument: "It costs $40.",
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

function route(kind: "two-way" | "advisor" | "one-way") {
  vi.mocked(decisionRoute).mockReturnValue({
    route: kind,
    audited: kind,
    reasons: [`the route is ${kind}`],
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repliesSince).mockReturnValue([]);
  vi.mocked(briefDigest).mockReturnValue(DIGEST);
  vi.mocked(parseVerdict).mockImplementation((body) => READS[body]);
  vi.mocked(matchedParts).mockReturnValue(MATCHED);
  vi.mocked(screenOn).mockReturnValue(true);
  vi.mocked(screenedFor).mockReturnValue(SCREENED_TEXT);
  vi.mocked(screenHold).mockReturnValue(undefined);
  vi.mocked(advisorTakesNoDefault).mockReturnValue(false);
  route("two-way");
});

describe("decideDefault asks the screen whether a due recheck is held", () => {
  it("asks the screen with the verdicts on the brief's current digest, so a stale verdict is left out", () => {
    decideDefault(input({ moneyScreenOn: true, verdicts: [CURRENT, STALE] }));

    expect(screenHold).toHaveBeenCalledWith(
      expect.objectContaining({ moneyScreenOn: true }),
      expect.anything(),
      [CURRENT],
    );
  });

  it("takes the two-way default when the screen holds nothing", () => {
    expect(decideDefault(input({ moneyScreenOn: true }))).toStrictEqual({
      outcome: "default",
      option: "A",
      reasons: ["the route is two-way"],
    });
  });

  it("holds a two-way default as one-way when the screen names money", () => {
    vi.mocked(screenHold).mockReturnValue(HOLD);

    expect(decideDefault(input({ moneyScreenOn: true }))).toStrictEqual({
      outcome: "one-way",
      reasons: [HOLD],
      money: true,
    });
  });

  it("holds an advisor-route default with the charter matcher on when the screen names money", () => {
    route("advisor");
    vi.mocked(screenHold).mockReturnValue(HOLD);

    expect(
      decideDefault(input({ moneyScreenOn: true, charterOn: true })),
    ).toStrictEqual({ outcome: "one-way", reasons: [HOLD], money: true });
  });

  it("takes the advisor-route default with the charter matcher on when the screen holds nothing", () => {
    route("advisor");

    expect(
      decideDefault(input({ moneyScreenOn: true, charterOn: true })),
    ).toStrictEqual({
      outcome: "default",
      option: "A",
      reasons: ["the route is advisor"],
    });
  });

  it("reads no screen for a one-way route, which takes no default anyway", () => {
    route("one-way");

    decideDefault(input({ moneyScreenOn: true }));

    expect(screenHold).not.toHaveBeenCalled();
  });
});

describe("decideDefault waits on a dated brief labelled decision:one-way-wait while the screen is on", () => {
  it("waits, naming the label, and asks the screen nothing", () => {
    expect(
      decideDefault(input({ moneyScreenOn: true, oneWayWait: true })),
    ).toStrictEqual({ outcome: "wait", reasons: [ONE_WAY_WAIT] });
    expect(screenHold).not.toHaveBeenCalled();
  });

  it("takes its default with the screen off, although the brief is labelled", () => {
    vi.mocked(screenOn).mockReturnValue(false);

    expect(decideDefault(input({ oneWayWait: true })).outcome).toBe("default");
  });

  it("leaves a brief with no default as one-way, not a wait, while the screen is on", () => {
    expect(
      decideDefault(
        input({
          moneyScreenOn: true,
          oneWayWait: true,
          brief: brief({ default: { kind: "none" } }),
        }),
      ),
    ).toStrictEqual({ outcome: "one-way", reasons: [NO_DEFAULT] });
  });
});

describe("decideDefault keeps the no-default route on the advisor flags alone", () => {
  it("reads no screen for a no-default brief with only decision-default-money-screen on, so its outcome is as before", () => {
    route("advisor");
    vi.mocked(screenHold).mockReturnValue(HOLD);

    expect(
      decideDefault(
        input({
          moneyScreenOn: true,
          charterOn: true,
          brief: brief({ default: { kind: "none" } }),
        }),
      ),
    ).toStrictEqual({
      outcome: "wait",
      reasons: ["the brief touches no hard limit, so the advisor decides it"],
    });
    expect(screenHold).not.toHaveBeenCalled();
  });
});

describe("decideDefault hands the screened text to the routes that read challenger text", () => {
  it("hands the doubt gate the screened text, so a money point in an unreadable comment reaches the router", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "one-way",
      audited: "one-way",
      reasons: [],
    });

    decideDefault(
      input({ doubtOn: true, verdicts: ["an unreadable comment"] }),
    );

    expect(screenedFor).toHaveBeenCalledWith(
      expect.objectContaining({ doubtOn: true }),
      expect.anything(),
      [],
    );
    expect(decisionRoute).toHaveBeenCalledWith(
      expect.anything(),
      true,
      undefined,
      expect.objectContaining({ screened: SCREENED_TEXT }),
    );
  });

  it("hands the no-default check the screened text, with decision-no-default-advisor on", () => {
    decideDefault(
      input({
        noDefaultAdvisorOn: true,
        brief: brief({ default: { kind: "none" } }),
      }),
    );

    expect(advisorTakesNoDefault).toHaveBeenCalledWith(
      expect.objectContaining({ screened: SCREENED_TEXT }),
    );
  });
});

describe("with every flag off, the default path takes its default as before", () => {
  it("takes the two-way default when the screen holds nothing, reading no screen text", () => {
    vi.mocked(screenOn).mockReturnValue(false);

    expect(decideDefault(input())).toStrictEqual({
      outcome: "default",
      option: "A",
      reasons: ["the route is two-way"],
    });
    expect(screenedFor).not.toHaveBeenCalled();
  });
});
