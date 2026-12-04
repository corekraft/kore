import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import type { BriefResult, DecisionBrief } from "./brief.js";
import {
  DEFAULT_PERIOD_HOURS,
  decideDefault,
  type DefaultInput,
  type OwnerComment,
} from "./default-rule.js";
import { briefDigest, parseVerdict, type Verdict } from "./markers.js";
import { decisionRoute, type GatedRoute } from "./two-way-route.js";

vi.mock("../ledger/index.js", () => ({
  classifyDecisionReply: vi.fn(),
}));
vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseVerdict: vi.fn(),
  briefDigest: vi.fn(),
}));
vi.mock("./two-way-route.js", () => ({
  decisionRoute: vi.fn(),
}));

const ISSUE = 2263;
const AUTHOR = "decide-2263";
const POSTED = "2026-11-29T10:00:00.000Z";
const PERIOD_END = "2026-11-30T10:00:00.000Z";
const DATE_PASSED = "2026-11-20";
const DATE_AHEAD = "2026-12-20";
const CURRENT = "c".repeat(64);
const OLD = "d".repeat(64);

const TWO_WAY_TESTS = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};

function brief(overrides: Partial<DecisionBrief> = {}): BriefResult {
  return {
    brief: {
      question: "Which store holds the backups?",
      category: "product-scope",
      options: ["A", "B"],
      evidence: ["#2222"],
      recommendation: "A",
      tests: TWO_WAY_TESTS,
      reversibility: "Behind an off flag.",
      unblocks: [2264],
      default: { kind: "dated", option: "A", date: DATE_PASSED },
      ...overrides,
    },
  };
}

function comment(
  body: string,
  at = "2026-11-29T12:00:00.000Z",
  issue = ISSUE,
): OwnerComment {
  return { body, at, issue };
}

function input(overrides: Partial<DefaultInput> = {}): DefaultInput {
  return {
    issue: ISSUE,
    now: "2026-11-30T10:00:01.000Z",
    postedAt: POSTED,
    body: "brief body",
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

const PASS: GatedRoute = {
  route: "two-way",
  audited: "two-way",
  reasons: [
    "all four tests pass, the matcher names no reserved category but product scope or architecture, and both challengers say two-way",
  ],
};

function readVerdict(digest: string) {
  const verdict: Verdict = {
    brief: ISSUE,
    counterArgument: "The flag still ships the dead path.",
    escalates: false,
    outsideProduct: false,
    digest,
    door: "two-way",
    tests: TWO_WAY_TESTS,
  };
  return {
    writer: { role: "challenger", session: "challenge-2263", model: "m" },
    verdict,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(briefDigest).mockReturnValue(CURRENT);
  vi.mocked(classifyDecisionReply).mockReturnValue(undefined);
  vi.mocked(decisionRoute).mockReturnValue(PASS);
  vi.mocked(parseVerdict).mockReturnValue(undefined);
});

describe("the default period", () => {
  it("is 24 hours, the one period constant the owner set on 2026-11-29", () => {
    expect(DEFAULT_PERIOD_HOURS).toBe(24);
  });
});

describe("a decision that is not yet due", () => {
  it("waits while the period has not passed, even when its default date has begun", () => {
    const outcome = decideDefault(input({ now: "2026-11-29T12:00:00.000Z" }));

    expect(outcome.outcome).toBe("wait");
    expect(decisionRoute).not.toHaveBeenCalled();
  });

  it("waits while the default date is ahead, even when the period has passed", () => {
    const outcome = decideDefault(
      input({
        brief: brief({
          default: { kind: "dated", option: "A", date: DATE_AHEAD },
        }),
      }),
    );

    expect(outcome.outcome).toBe("wait");
    expect(decisionRoute).not.toHaveBeenCalled();
  });

  it("is not due at the instant the period ends, since it must be past", () => {
    expect(decideDefault(input({ now: PERIOD_END })).outcome).toBe("wait");
  });

  it("waits when the posting time cannot be read, rather than defaulting", () => {
    expect(decideDefault(input({ postedAt: "not a time" })).outcome).toBe(
      "wait",
    );
  });
});

describe("silence broken by the owner", () => {
  it.each<[string, DecisionReply]>([
    ["an approval", { kind: "approve" }],
    ["a rejection", { kind: "reject" }],
    ["a hold", { kind: "hold" }],
    ["an option", { kind: "option", option: "B" }],
    ["approve all", { kind: "approve-all", at: "2026-11-30T09:00:00.000Z" }],
    ["a question", { kind: "question" }],
    ["free text", { kind: "free-text" }],
  ])("waits when the owner's untagged reply is %s", (_, reply) => {
    vi.mocked(classifyDecisionReply).mockReturnValue(reply);

    const outcome = decideDefault(input({ comments: [comment("reply")] }));

    expect(outcome.outcome).toBe("wait");
    expect(decisionRoute).not.toHaveBeenCalled();
  });

  it("reads each comment with its own body, issue and time, as the classifier takes them", () => {
    decideDefault(
      input({
        comments: [comment("approve all", "2026-11-29T12:00:00.000Z", 1923)],
      }),
    );

    expect(classifyDecisionReply).toHaveBeenCalledWith(
      "approve all",
      1923,
      "2026-11-29T12:00:00.000Z",
    );
  });

  it("does not let a comment from before the brief was posted break silence", () => {
    vi.mocked(classifyDecisionReply).mockReturnValue({ kind: "approve" });

    const outcome = decideDefault(
      input({ comments: [comment("approve", "2026-11-28T12:00:00.000Z")] }),
    );

    expect(outcome.outcome).toBe("default");
  });

  it("keeps the decision silent when a comment is a reaction or tagged, which the classifier reads as nothing", () => {
    vi.mocked(classifyDecisionReply).mockReturnValue(undefined);

    const outcome = decideDefault(
      input({
        comments: [
          comment(""),
          comment("sender: the main session (gh issue comment)\n\napprove"),
        ],
      }),
    );

    expect(outcome.outcome).toBe("default");
  });

  it("waits while paused, even when due and silent", () => {
    const outcome = decideDefault(input({ paused: true }));

    expect(outcome.outcome).toBe("wait");
    expect(decisionRoute).not.toHaveBeenCalled();
  });
});

describe("a due and silent decision whose brief cannot take a default", () => {
  it("is one-way when the brief is unreadable, with each missing field as a reason", () => {
    const outcome = decideDefault(
      input({
        brief: { missing: [{ field: "default", reason: "it has no date" }] },
      }),
    );

    expect(outcome.outcome).toBe("one-way");
    expect(outcome.reasons.join("\n")).toContain("default");
    expect(outcome.reasons.join("\n")).toContain("it has no date");
  });

  it("is one-way when the question has no brief, so no default exists", () => {
    const outcome = decideDefault(input({ brief: undefined }));

    expect(outcome.outcome).toBe("one-way");
    expect(outcome.reasons.length).toBeGreaterThan(0);
  });

  it("is one-way when the brief names no default, as a one-way door never defaults", () => {
    const outcome = decideDefault(
      input({ brief: brief({ default: { kind: "none" } }) }),
    );

    expect(outcome.outcome).toBe("one-way");
    expect(outcome.reasons.join("\n")).toContain("names no default");
  });
});

describe("a due and silent decision that fails the re-check", () => {
  it("is one-way with the route check's own reasons when it says one-way", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "one-way",
      audited: "one-way",
      reasons: ["the matcher names destruction, which is reserved"],
    });

    const outcome = decideDefault(input({ matched: "destruction" }));

    expect(outcome).toEqual({
      outcome: "one-way",
      reasons: ["the matcher names destruction, which is reserved"],
    });
  });

  it("is one-way, and says so, when the brief changed since its verdict", () => {
    vi.mocked(parseVerdict).mockReturnValue(readVerdict(OLD));
    vi.mocked(decisionRoute).mockReturnValue({
      route: "one-way",
      audited: "one-way",
      reasons: ["no in-product challenger says two-way"],
    });

    const outcome = decideDefault(input({ verdicts: ["stale verdict"] }));

    expect(outcome.outcome).toBe("one-way");
    expect(outcome.reasons.join("\n")).toContain("changed since");
  });

  it("gives the route check only the verdicts whose digest is the brief's current digest", () => {
    vi.mocked(parseVerdict).mockImplementation((body) =>
      readVerdict(body === "current verdict" ? CURRENT : OLD),
    );

    decideDefault(input({ verdicts: ["current verdict", "stale verdict"] }));

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({ verdicts: ["current verdict"] }),
      true,
    );
  });
});

describe("a due and silent two-way decision while the two-way check is off", () => {
  it("is one-way, with the reason the flag gives, since the route is asked with the flag off", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "one-way",
      audited: "two-way",
      reasons: ["decision-two-way-check is off"],
    });

    const outcome = decideDefault(input({ twoWayOn: false }));

    expect(decisionRoute).toHaveBeenCalledWith(expect.anything(), false);
    expect(outcome).toEqual({
      outcome: "one-way",
      reasons: ["decision-two-way-check is off"],
    });
  });
});

describe("a due and silent decision that passes the re-check", () => {
  it("takes the brief's default option, with the check's reasons", () => {
    expect(decideDefault(input())).toEqual({
      outcome: "default",
      option: "A",
      reasons: PASS.reasons,
    });
  });

  it("re-checks against the current matcher, reserved list and author", () => {
    decideDefault(input({ matched: undefined, reserved: ["product-scope"] }));

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        issue: ISSUE,
        matched: undefined,
        reserved: ["product-scope"],
        author: AUTHOR,
      }),
      true,
    );
  });
});

describe("a round carried from a superseded brief", () => {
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
});
