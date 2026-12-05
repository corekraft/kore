import { beforeEach, describe, expect, it, vi } from "vitest";
import { unblockInputOf, unblockOf, type UnblockEdge } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import { resumeOf } from "./answer-hold.js";
import { isRejectNotice, rejectOf } from "./answer-reject.js";
import type { AnswerInput } from "./answer.js";
import type { DecisionBrief } from "./brief.js";

vi.mock("./answer-hold.js", () => ({
  resumeOf: vi.fn(),
}));
vi.mock("./answer-hold-apply.js", () => ({
  liftPause: vi.fn(),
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

function edge(blocker: number, blocked: number, hotFile = false): UnblockEdge {
  return { blocker, blocked, hotFile };
}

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

function input(): AnswerInput {
  return {
    issue: DECISION,
    state: "open",
    brief: BRIEF,
    owner: "corekraft-owner",
    comments: [],
    graph: [],
    env: {},
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `sender: the main session (${command})\n${body}`,
  }));
  graphOf([], [DECISION]);
});

describe("rejectOf closes the decision as not planned, sending its direct dependents to triage", () => {
  it("names the transitive dependents as affected and the direct one as sent to triage, with its notice", () => {
    graphOf(
      [edge(DECISION, 5), edge(5, 6), edge(6, 7)],
      [DECISION, 5, 6, 7],
      [5, 6, 7],
    );

    const action = rejectOf(input(), BRIEF, false);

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
    expect(rejectOf(input(), BRIEF, false)).toEqual({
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

    expect(rejectOf(input(), BRIEF, false)).toMatchObject({
      outcome: "reject",
      direct: [],
      comment: `${REJECTED}\nAffected, not unblocked: none.\nSent to triage: none.`,
    });
  });

  it("a direct dependent that is already closed is not sent to triage", () => {
    graphOf([edge(DECISION, 8)], [DECISION]);

    expect(rejectOf(input(), BRIEF, false)).toMatchObject({
      outcome: "reject",
      direct: [],
    });
  });
});

describe("rejectOf carries resume when the decision is paused, so the pause lifts before the close", () => {
  it("a paused decision's reject carries resume, and an unpaused one carries none", () => {
    vi.mocked(resumeOf).mockReturnValueOnce({ resume: true });
    expect(rejectOf(input(), BRIEF, false)).toMatchObject({
      outcome: "reject",
      resume: true,
    });

    vi.mocked(resumeOf).mockReturnValueOnce({});
    expect(rejectOf(input(), BRIEF, false)).not.toHaveProperty("resume");
  });
});

describe("rejectOf re-reads a reject already answered and refuses what it cannot sign", () => {
  it("a reject already answered posts no decision comment, but still returns the notice a dependent may lack", () => {
    graphOf([edge(DECISION, 5)], [DECISION, 5], [5]);

    expect(rejectOf(input(), BRIEF, true)).toEqual({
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

    expect(rejectOf(input(), BRIEF, false)).toEqual({
      outcome: "refused",
      reason: "KORE_ROLE is set but KORE_AGENT is not.",
    });
  });

  it("a notice the environment cannot sign refuses the reject, even when the decision's comment is already on the issue", () => {
    vi.mocked(signedBody).mockReturnValueOnce({
      error: "KORE_ROLE is set but KORE_AGENT is not.",
    });

    expect(rejectOf(input(), BRIEF, true)).toEqual({
      outcome: "refused",
      reason: "KORE_ROLE is set but KORE_AGENT is not.",
    });
  });
});

describe("a reject notice on a dependent", () => {
  it.each([
    [ANSWER_COMMAND, NOTICE, true],
    [ANSWER_COMMAND, `${SENDER}\nSomething else.`, false],
    ["pr open", NOTICE, false],
  ])(
    "from %s is recognised only as the answer command's",
    (command, body, is) => {
      vi.mocked(readSender).mockReturnValue({ command });

      expect(isRejectNotice(body)).toBe(is);
    },
  );
});
