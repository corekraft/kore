import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import { decideDefault, type DefaultInput } from "./default-rule.js";
import { repliesSince } from "./default-replies.js";
import { screenedFor, screenHold, screenOn } from "./default-screen.js";
import { DOUBT_ADVISOR_REASON } from "./doubt-to-advisor.js";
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
const MODELS = ["haiku-5-5", "gpt-sonnet-5"];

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
        noExternalEffect: false,
        destroysNothing: true,
      },
      reversibility: "Behind an off flag.",
      unblocks: [3269],
      default: { kind: "dated", option: "A", date: "2026-12-02" },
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
    reserved: ["product-scope"],
    verdicts: [],
    author: AUTHOR,
    twoWayOn: true,
    charterOn: true,
    doubtOn: true,
    ...overrides,
  };
}

const CHALLENGER = {
  route: "advisor",
  audited: "advisor",
  reasons: [DOUBT_ADVISOR_REASON],
  challenger: { avoidModels: MODELS },
} as const;
const ONE_WAY = {
  route: "one-way",
  audited: "one-way",
  reasons: ["the two-way-door test noExternalEffect is unticked"],
} as const;

function doubtGatesPassed(): boolean {
  return vi
    .mocked(decisionRoute)
    .mock.calls.some((call) => call[3] !== undefined);
}

function routes(doubtGateOn: boolean) {
  vi.mocked(decisionRoute).mockImplementation((_input, _two, _none, doubt) =>
    doubtGateOn && doubt?.on === true ? CHALLENGER : ONE_WAY,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(matchedParts).mockReturnValue(MATCHED);
  vi.mocked(repliesSince).mockReturnValue([]);
  vi.mocked(screenedFor).mockReturnValue(SCREENED);
});

describe("decideDefault with decision-doubt-to-advisor", () => {
  it("hands a doubted brief to the advisor with a second challenger, not to the owner", () => {
    routes(true);
    expect(decideDefault(input())).toStrictEqual({
      outcome: "advisor-challenger",
      reasons: [DOUBT_ADVISOR_REASON],
      avoidModels: MODELS,
    });
  });

  it("never takes a default on a doubted brief, even one whose date has passed", () => {
    routes(true);
    const outcome = decideDefault(input({ now: "2026-12-30T10:00:00.000Z" }));
    expect(outcome.outcome).not.toBe("default");
  });

  it("routes a doubted brief before its default date, so the advisor does not wait for it", () => {
    routes(true);
    expect(
      decideDefault(input({ now: "2026-11-30T10:00:00.000Z" })).outcome,
    ).toBe("advisor-challenger");
  });

  it("routes a doubted no-default brief by the doubt route, so one brief takes one route", () => {
    routes(true);
    const outcome = decideDefault(
      input({ brief: brief({ default: { kind: "none" } }) }),
    );
    expect(outcome.outcome).toBe("advisor-challenger");
  });

  it("keeps a paused brief with the owner's pause, before any doubt is read", () => {
    routes(true);
    expect(decideDefault(input({ paused: true })).outcome).toBe("wait");
    expect(decisionRoute).not.toHaveBeenCalled();
  });

  it("waits, and takes no default, on a brief the owner has held, so no doubt route applies", () => {
    routes(true);
    vi.mocked(screenOn).mockReturnValue(true);
    const outcome = decideDefault(input({ oneWayWait: true }));
    expect(outcome.outcome).toBe("wait");
    expect(doubtGatesPassed()).toBe(false);
  });

  it("reads no doubt gate when the flag is off, so the owner route is unchanged", () => {
    routes(true);
    const outcome = decideDefault(input({ doubtOn: false }));
    expect(outcome.outcome).toBe("one-way");
    expect(doubtGatesPassed()).toBe(false);
  });

  it("passes the keep rule's text, the matched brief text read with the charter, into the doubt gate", () => {
    routes(true);
    decideDefault(input());
    expect(matchedParts).toHaveBeenCalledWith(
      BODY,
      expect.objectContaining({ category: "product-scope" }),
      true,
    );
    expect(vi.mocked(decisionRoute).mock.calls[0]?.[3]).toStrictEqual({
      on: true,
      parts: MATCHED,
      screened: SCREENED,
    });
  });
});

describe("decideDefault with a brief that is not in doubt", () => {
  it("leaves it to its existing route", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "two-way",
      audited: "two-way",
      reasons: ["all four tests pass"],
    });
    expect(
      decideDefault(input({ doubtOn: true, now: "2026-12-30T10:00:00.000Z" }))
        .outcome,
    ).toBe("default");
  });
});

describe("decideDefault screens the doubted brief's text with decision-doubt-to-advisor on", () => {
  it("asks for the screened text of the decision it was given, with the doubt flag on", () => {
    routes(true);
    const given = input();
    decideDefault(given);
    expect(screenedFor).toHaveBeenCalledWith(given, given.brief, []);
  });

  it("asks the money screen about a dated brief on its default recheck", () => {
    vi.mocked(decisionRoute).mockImplementation((_input, _two, _none, doubt) =>
      doubt === undefined ? CHALLENGER : ONE_WAY,
    );
    const given = input({ now: "2026-12-30T10:00:00.000Z" });
    decideDefault(given);
    expect(screenHold).toHaveBeenCalledWith(given, given.brief, []);
  });
});
