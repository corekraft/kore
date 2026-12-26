import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchedBy, parseBrief } from "../decision/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import {
  factoryShare,
  goalNumbers,
  hardLimitQuestions,
  loopIdeas,
  ownerInterrupts,
  productOutcomes,
  type ClosedIssue,
  type GoalFacts,
} from "./goal-metrics.js";

vi.mock("../ledger/index.js", () => ({ OWNER_ITEMS_ISSUE: 1923 }));
vi.mock("../decision/index.js", () => ({
  matchedBy: vi.fn(),
  parseBrief: vi.fn(),
}));

const QUESTION = "May we act while hold all stands";
const WINDOW = {
  from: "2026-12-01T00:00:00.000Z",
  to: "2026-12-08T00:00:00.000Z",
};
const IN = "2026-12-03T12:00:00.000Z";

const closed = (
  number: number,
  labels: string[],
  over: Partial<ClosedIssue> = {},
): ClosedIssue => ({
  number,
  labels,
  closedAt: IN,
  stateReason: "COMPLETED",
  ...over,
});

const event = (kind: string, over: Record<string, unknown> = {}): LedgerEvent =>
  ({ kind, occurredAt: IN, ...over }) as unknown as LedgerEvent;

describe("product outcomes closed", () => {
  const count = (
    issues: ClosedIssue[],
    merged: number[] = [],
    recorded: number[] = [],
  ) =>
    productOutcomes(
      issues,
      new Set(merged),
      recorded.map((number) => event("outcome", { number })),
      WINDOW,
    );

  it("counts a completed product issue that a merged pull request names", () => {
    expect(count([closed(1, ["product-cli"])], [1])).toEqual([1]);
  });

  it("counts one that closed on a recorded outcome, by label or ledger", () => {
    const issues = [
      closed(1, ["product-cli", "outcome:confirmed"]),
      closed(2, ["product-secrets"]),
    ];
    expect(count(issues, [], [2])).toEqual([1, 2]);
  });

  it("does not count one with neither a merge nor a recorded outcome", () => {
    expect(count([closed(1, ["product-cli"])])).toEqual([]);
  });

  it("does not count factory work, product-none or an issue with no product label", () => {
    const issues = [
      closed(1, ["product-factory"]),
      closed(2, ["product-none"]),
      closed(3, ["bug"]),
      closed(4, ["product-cli", "product-factory"]),
    ];
    expect(count(issues, [1, 2, 3, 4])).toEqual([]);
  });

  it("does not count an issue closed as not planned", () => {
    const issue = closed(1, ["product-cli"], { stateReason: "NOT_PLANNED" });
    expect(count([issue], [1])).toEqual([]);
  });

  it("counts a close at the window's start and none at its end or before it", () => {
    const issues = [
      closed(1, ["product-cli"], { closedAt: WINDOW.from }),
      closed(2, ["product-cli"], { closedAt: WINDOW.to }),
      closed(3, ["product-cli"], { closedAt: "2026-11-30T23:59:59Z" }),
    ];
    expect(count(issues, [1, 2, 3])).toEqual([1]);
  });
});

describe("owner interrupts", () => {
  const raised = (number: number, createdAt = IN) => ({ number, createdAt });

  it("counts each decision issue raised in the window that the advisor did not decide", () => {
    const events = [event("decision.made", { number: 2 })];
    const decisions = [
      raised(1),
      raised(2),
      raised(3, "2026-11-30T00:00:00Z"),
      raised(1923),
    ];
    expect(ownerInterrupts(decisions, events, WINDOW)).toBe(1);
  });

  it("adds each question asked in a session and each other issue routed to the owner, once", () => {
    const events = [
      event("owner.asked"),
      event("owner.asked"),
      event("decision.routed", { route: "owner", number: 1 }),
      event("decision.routed", { route: "owner", number: 8 }),
      event("decision.routed", { route: "owner", number: 8 }),
      event("decision.routed", { route: "advisor", number: 9 }),
      event("owner.replied"),
      event("owner.asked", { occurredAt: "2026-11-30T00:00:00Z" }),
    ];
    expect(ownerInterrupts([raised(1)], events, WINDOW)).toBe(4);
  });
});

describe("factory share of work in flight", () => {
  it("is the part of the issues in flight that carry product-factory, against a 30 percent limit", () => {
    const share = factoryShare([
      { number: 1, labels: ["product-factory"] },
      { number: 2, labels: ["product-cli"] },
      { number: 3, labels: [] },
      { number: 4, labels: ["product-secrets"] },
    ]);
    expect(share).toEqual({
      inFlight: 4,
      factory: 1,
      share: 0.25,
      limit: 0.3,
    });
  });

  it("has no share when nothing is in flight", () => {
    expect(factoryShare([]).share).toBeNull();
  });
});

describe("loop ideas kept and reverted", () => {
  it("keeps a confirmed harness idea and reverts a reverted one, in the window only", () => {
    const events = [
      event("outcome", { idea: "0001", label: "outcome:confirmed" }),
      event("outcome", { idea: "0002", label: "outcome:refuted" }),
      event("outcome", { idea: "0003", label: "outcome:confirmed" }),
      event("harness-change-reverted", { idea: "0002" }),
      event("harness-change-reverted", {
        idea: "0004",
        occurredAt: "2026-11-01T00:00:00Z",
      }),
    ];
    expect(
      loopIdeas(events, new Set(["0001", "0002", "0004"]), WINDOW),
    ).toEqual({ kept: ["0001"], reverted: ["0002"] });
  });
});

describe("open hard-limit questions", () => {
  beforeEach(() => {
    vi.mocked(parseBrief).mockImplementation((body) =>
      body === "unparsed"
        ? { missing: [] }
        : ({
            brief: { question: `q:${body}`, recommendation: "r" },
          } as ReturnType<typeof parseBrief>),
    );
    vi.mocked(matchedBy).mockImplementation((text) =>
      text.includes("hard") ? "destruction" : undefined,
    );
  });

  const decision = (issue: number, title: string, body: string) => ({
    issue,
    title,
    body,
  });

  it("lists an open question whose question and recommendation the matcher reserves", () => {
    const found = hardLimitQuestions([
      decision(2, "b", "hard"),
      decision(1, "a", "soft"),
    ]);
    expect(found).toEqual([{ issue: 2, title: "b" }]);
    expect(matchedBy).toHaveBeenCalledWith("q:hard", true);
    expect(matchedBy).toHaveBeenCalledWith("r", false);
  });

  it("lists an open question whose question field the matcher reserves for hold all, with the question in that field", () => {
    vi.mocked(parseBrief).mockReturnValue({
      brief: { question: QUESTION, recommendation: "r" },
    } as ReturnType<typeof parseBrief>);
    vi.mocked(matchedBy).mockImplementation((text, isQuestion) =>
      text === QUESTION && isQuestion ? "charter" : undefined,
    );

    const found = hardLimitQuestions([decision(4, "hold", "brief")]);

    expect(matchedBy).toHaveBeenCalledWith(QUESTION, true);
    expect(found).toEqual([{ issue: 4, title: "hold" }]);
  });

  it("matches an unreadable brief on its title and body, so it is not hidden", () => {
    hardLimitQuestions([decision(3, "hard title", "unparsed")]);
    expect(matchedBy).toHaveBeenCalledWith("hard title\nunparsed", false);
  });

  it("never lists the owner-items issue itself", () => {
    expect(hardLimitQuestions([decision(1923, "hard", "hard")])).toEqual([]);
  });
});

describe("the one function goal-check and the scorecard read", () => {
  it("returns the three metrics for a window", () => {
    const facts: GoalFacts = {
      closed: [closed(1, ["product-cli"])],
      mergedLinks: new Set([1]),
      events: [event("owner.asked")],
      decisions: [],
      inFlight: [{ number: 5, labels: ["product-factory"] }],
    };
    expect(goalNumbers(facts, WINDOW)).toEqual({
      productOutcomes: 1,
      ownerInterrupts: 1,
      factoryShare: { inFlight: 1, factory: 1, share: 1, limit: 0.3 },
    });
  });
});
