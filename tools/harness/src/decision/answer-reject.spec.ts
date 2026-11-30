import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf, type UnblockEdge } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import type { DecisionBrief } from "./brief.js";
import {
  ANSWER_COMMAND,
  decideAnswer,
  type AnswerComment,
  type AnswerInput,
} from "./answer.js";

vi.mock("../ledger/index.js", () => ({
  classifyDecisionReply: vi.fn(),
}));
vi.mock("../queue/index.js", () => ({
  unblockInputOf: vi.fn(),
  unblockOf: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
  signedBody: vi.fn(),
}));

const DECISION = 2300;
const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const T3 = "2026-11-29T12:00:00.000Z";
const SENDER = `sender: the main session (${ANSWER_COMMAND})`;
const QUESTION = "Which store holds the backups?";
const REJECTED = `${SENDER}\nRejected: the decision closes as not planned.`;
const NOTICE = `${SENDER}\nRejected: #2300 (${QUESTION}) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.`;

const BRIEF: DecisionBrief = {
  question: QUESTION,
  category: "product-scope",
  options: ["A: the object store, costs more", "B: the local disk, costs less"],
  evidence: ["#2222"],
  recommendation: "A",
  tests: {
    flagOrNoChange: true,
    revertable: true,
    noExternalEffect: true,
    destroysNothing: true,
  },
  reversibility: "Behind an off flag.",
  unblocks: [2301],
  default: { kind: "none" },
};

const REPLIES: Record<string, DecisionReply> = {
  approve: { kind: "approve" },
  reject: { kind: "reject" },
};

function owner(body: string, at: string): AnswerComment {
  return { body, at };
}

function edge(blocker: number, blocked: number, hotFile = false): UnblockEdge {
  return { blocker, blocked, hotFile };
}

/** The counter's view of the graph: the edges, the open items, and the transitive dependents it walks to. */
function graphOf(
  edges: readonly UnblockEdge[],
  open: readonly number[],
  dependents: readonly number[] = [],
): void {
  vi.mocked(unblockInputOf).mockReturnValue({
    edges,
    open: new Set(open),
  });
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set(dependents),
    ready: new Set<number>(),
  });
}

function input(overrides: Partial<AnswerInput> = {}): AnswerInput {
  return {
    issue: DECISION,
    state: "open",
    brief: BRIEF,
    comments: [owner("reject", T1)],
    graph: [],
    env: {},
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readSender).mockImplementation((body) => {
    const match = /^sender: [^\n(]*\(([^)\n]+)\)/.exec(body);
    return match === null ? undefined : { command: match[1] ?? "" };
  });
  vi.mocked(classifyDecisionReply).mockImplementation(
    (body) => REPLIES[body.trim()],
  );
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `sender: the main session (${command})\n${body}`,
  }));
  graphOf([], [DECISION]);
});

describe("decideAnswer closes a decision on reject as not planned", () => {
  it("reject closes the decision as not planned: affected, not unblocked, with the transitive dependents listed and the direct one sent to triage", () => {
    graphOf(
      [edge(DECISION, 5), edge(5, 6), edge(6, 7)],
      [DECISION, 5, 6, 7],
      [5, 6, 7],
    );

    const action = decideAnswer(input());

    expect(unblockOf).toHaveBeenCalledWith(DECISION, {
      edges: [edge(DECISION, 5), edge(5, 6), edge(6, 7)],
      open: new Set([DECISION, 5, 6, 7]),
    });
    expect(action).toEqual({
      outcome: "reject",
      issue: DECISION,
      comment: `${REJECTED}\nAffected, not unblocked: 3 open issues transitively: #5, #6, #7.\nSent to triage: #5.`,
      dependents: [5, 6, 7],
      direct: [5],
      notice: NOTICE,
    });
  });

  it("a reject with no dependents says none for both lines and sends none to triage", () => {
    const action = decideAnswer(input());

    expect(action).toEqual({
      outcome: "reject",
      issue: DECISION,
      comment: `${REJECTED}\nAffected, not unblocked: none.\nSent to triage: none.`,
      dependents: [],
      direct: [],
      notice: NOTICE,
    });
  });

  it("a hot-file edge is not a dependency, so its item is neither affected nor sent to triage", () => {
    graphOf([edge(DECISION, 9, true)], [DECISION, 9]);

    const action = decideAnswer(input());

    expect(action).toMatchObject({
      outcome: "reject",
      direct: [],
      comment: `${REJECTED}\nAffected, not unblocked: none.\nSent to triage: none.`,
    });
  });

  it("a direct dependent that is already closed is not sent to triage", () => {
    graphOf([edge(DECISION, 8)], [DECISION]);

    const action = decideAnswer(input());

    expect(action).toMatchObject({ outcome: "reject", direct: [] });
  });
});

describe("decideAnswer re-reads a reject already answered and refuses what it cannot sign", () => {
  it("a reject already answered posts no decision comment, but still returns the notice a dependent may lack", () => {
    graphOf([edge(DECISION, 5)], [DECISION, 5], [5]);
    const posted = owner(
      `${REJECTED}\nAffected, not unblocked: 1 open issue transitively: #5.\nSent to triage: #5.`,
      T2,
    );

    const action = decideAnswer(
      input({ comments: [owner("reject", T1), posted] }),
    );

    expect(action).toEqual({
      outcome: "reject",
      issue: DECISION,
      comment: undefined,
      dependents: [5],
      direct: [5],
      notice: NOTICE,
    });
    expect(signedBody).toHaveBeenCalledTimes(1);
  });

  it("a reject the environment cannot sign refuses with the reason, and posts nothing", () => {
    vi.mocked(signedBody).mockReturnValueOnce({
      error: "KORE_ROLE is set but KORE_AGENT is not.",
    });

    const action = decideAnswer(input());

    expect(action).toEqual({
      outcome: "refused",
      reason: "KORE_ROLE is set but KORE_AGENT is not.",
    });
  });
});

describe("decideAnswer reads a reopened decision's latest reply", () => {
  it("a reject after an approve on a reopened decision closes as not planned", () => {
    const posted = owner(
      `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.`,
      T2,
    );

    const action = decideAnswer(
      input({ comments: [owner("approve", T1), posted, owner("reject", T3)] }),
    );

    expect(action).toMatchObject({ outcome: "reject", issue: DECISION });
    expect(action).toHaveProperty(
      "comment",
      `${REJECTED}\nAffected, not unblocked: none.\nSent to triage: none.`,
    );
  });

  it("an approve after a posted reject closes on the recommendation, not as not planned, and sends nothing to triage", () => {
    const posted = owner(`${REJECTED}\nAffected, not unblocked: none.`, T2);

    const action = decideAnswer(
      input({ comments: [owner("reject", T1), posted, owner("approve", T3)] }),
    );

    expect(action).toEqual({
      outcome: "close",
      issue: DECISION,
      comment: `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.\nUnblocks no open issue.\nDirectly ready: none.`,
      dependents: [],
      ready: [],
    });
  });
});
