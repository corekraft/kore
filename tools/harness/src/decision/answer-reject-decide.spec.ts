import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import {
  ANSWER_COMMAND,
  decideAnswer,
  type AnswerComment,
  type AnswerInput,
} from "./answer.js";
import {
  isRejectAnswer,
  rejectOf,
  type AnswerReject,
} from "./answer-reject.js";
import { latestReply, recordAgreesWith } from "./answer-reading.js";
import type { DecisionBrief } from "./brief.js";

vi.mock("./option-name.js");
vi.mock("./answer-reading.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./answer-reading.js")>()),
  labelOf: vi.fn(),
  latestReply: vi.fn(),
  namedOptionOf: vi.fn(),
  optionNameOf: vi.fn(),
  optionNamed: vi.fn(),
  readingOf: vi.fn(),
  recordAgreesWith: vi.fn(),
  spawnOf: vi.fn(),
}));
vi.mock("../queue/index.js", () => ({
  unblockInputOf: vi.fn(),
  unblockOf: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
  signedBody: vi.fn(),
}));
vi.mock("./answer-reject.js", () => ({
  applyReject: vi.fn(),
  isRejectAnswer: vi.fn(),
  rejectOf: vi.fn(),
}));
vi.mock("./answer-hold.js", () => ({
  holdOf: vi.fn(),
  liftOf: vi.fn(),
  questionOf: vi.fn(),
  resumeOf: vi.fn(),
}));

const DECISION = 2300;
const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const T3 = "2026-11-29T12:00:00.000Z";
const SENDER = `sender: the main session (${ANSWER_COMMAND})`;
const REJECTED = `${SENDER}\nRejected: the decision closes as not planned.`;

const BRIEF: DecisionBrief = {
  question: "Which store holds the backups?",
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

const REJECT_ACTION: AnswerReject = {
  outcome: "reject",
  issue: DECISION,
  comment: `${REJECTED}\nAffected, not unblocked: none.\nSent to triage: none.`,
  dependents: [],
  direct: [],
  notice: `${SENDER}\nRejected: #2300 (Which store holds the backups?) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.`,
};

function owner(body: string, at: string): AnswerComment {
  return { body, at, login: "corekraft-owner" };
}

function input(overrides: Partial<AnswerInput> = {}): AnswerInput {
  return {
    issue: DECISION,
    state: "open",
    brief: BRIEF,
    owner: "corekraft-owner",
    comments: [owner("approve", T1)],
    graph: [],
    env: {},
    ...overrides,
  };
}

function latestIs(reply: DecisionReply, at: string): void {
  vi.mocked(latestReply).mockReturnValue({ reply, at: Date.parse(at) });
}

beforeEach(() => {
  vi.resetAllMocks();
  latestIs({ kind: "approve" }, T1);
  vi.mocked(readSender).mockImplementation((body) => {
    const match = /^sender: [^\n(]*\(([^)\n]+)\)/.exec(body);
    return match === null ? undefined : { command: match[1] ?? "" };
  });
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `sender: the main session (${command})\n${body}`,
  }));
  vi.mocked(isRejectAnswer).mockImplementation((body) =>
    body.includes("Rejected: the decision closes as not planned."),
  );
  vi.mocked(rejectOf).mockReturnValue(REJECT_ACTION);
  vi.mocked(unblockInputOf).mockReturnValue({ edges: [], open: new Set() });
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set<number>(),
    ready: new Set<number>(),
  });
});

describe("decideAnswer answers a reject through rejectOf, from the owner's latest reply", () => {
  it("the latest owner reply decides, so an earlier approve does not close over a later reject, which is answered as not planned", () => {
    latestIs({ kind: "reject" }, T2);

    const action = decideAnswer(
      input({ comments: [owner("approve", T1), owner("reject", T2)] }),
    );

    expect(rejectOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: DECISION }),
      BRIEF,
      false,
    );
    expect(action).toBe(REJECT_ACTION);
  });

  it("a reject after an approve on a reopened decision is answered as not planned", () => {
    latestIs({ kind: "reject" }, T3);
    const posted = owner(
      `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.`,
      T2,
    );

    const action = decideAnswer(
      input({ comments: [owner("approve", T1), posted, owner("reject", T3)] }),
    );

    expect(rejectOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: DECISION }),
      BRIEF,
      false,
    );
    expect(action).toBe(REJECT_ACTION);
  });

  it("a posted reject with no newer owner reply is re-read for its notices, not answered afresh", () => {
    latestIs({ kind: "reject" }, T1);
    vi.mocked(recordAgreesWith).mockReturnValue(true);
    const posted = owner(
      `${REJECTED}\nAffected, not unblocked: none.\nSent to triage: none.`,
      T2,
    );

    const action = decideAnswer(
      input({ comments: [owner("reject", T1), posted] }),
    );

    expect(rejectOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: DECISION }),
      BRIEF,
      true,
    );
    expect(action).toBe(REJECT_ACTION);
  });

  it("an approve after a posted reject closes on the recommendation, not as not planned, and sends nothing to triage", () => {
    latestIs({ kind: "approve" }, T3);
    const posted = owner(`${REJECTED}\nAffected, not unblocked: none.`, T2);

    const action = decideAnswer(
      input({ comments: [owner("reject", T1), posted, owner("approve", T3)] }),
    );

    expect(rejectOf).not.toHaveBeenCalled();
    expect(action).toEqual({
      outcome: "close",
      issue: DECISION,
      comment: `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.\nUnblocks no open issue.\nDirectly ready: none.`,
      dependents: [],
      ready: [],
    });
  });
});
