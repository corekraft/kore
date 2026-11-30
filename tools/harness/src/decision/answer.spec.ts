import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import {
  ANSWER_COMMAND,
  decideAnswer,
  type AnswerComment,
  type AnswerInput,
} from "./answer.js";
import { isRejectAnswer, rejectOf } from "./answer-reject.js";
import { resumeOf } from "./answer-hold.js";
import { optionNameOf, optionNamed } from "./answer-reading.js";
import type { DecisionBrief } from "./brief.js";
// The option readers reach this spec through answer-reading.ts's re-export of option-name.ts, which option-name.spec.ts tests.
vi.mock("./option-name.js");
vi.mock("../ledger/index.js", () => ({ classifyDecisionReply: vi.fn() }));
// REPLY_LABELS stays real: the reply labels name the other replies. spawnOf and the researcher's name and brief are mocked.
vi.mock("./answer-reading.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./answer-reading.js")>()),
  namedOptionOf: vi.fn(),
  optionNameOf: vi.fn(),
  optionNamed: vi.fn(),
  readingOf: vi.fn(),
  spawnOf: vi.fn(),
}));
vi.mock("./answer-researcher.js");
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
const UNBLOCK_INPUT = { edges: [], open: new Set<number>() };

const TWO_WAY_TESTS = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};

const BRIEF: DecisionBrief = {
  question: "Which store holds the backups?",
  category: "product-scope",
  options: ["A: the object store, costs more", "B: the local disk, costs less"],
  evidence: ["#2222"],
  recommendation: "A",
  tests: TWO_WAY_TESTS,
  reversibility: "Behind an off flag.",
  unblocks: [2301],
  default: { kind: "none" },
};

/** The owner's replies the classifier reads, keyed by the trimmed body. */
const REPLIES: Record<string, DecisionReply> = {
  approve: { kind: "approve" },
  reject: { kind: "reject" },
  hold: { kind: "hold" },
  "option B": { kind: "option", option: "B" },
  "option b": { kind: "option", option: "b" },
  "option C": { kind: "option", option: "C" },
  "approve all": { kind: "approve-all", at: T1 },
  "is it safe?": { kind: "question" },
  "maybe, check the flag": { kind: "free-text" },
};

function owner(body: string, at: string): AnswerComment {
  return { body, at };
}

function input(overrides: Partial<AnswerInput> = {}): AnswerInput {
  return {
    issue: DECISION,
    state: "open",
    brief: BRIEF,
    comments: [owner("approve", T1)],
    graph: [],
    env: {},
    ...overrides,
  };
}

// The option letters of the brief above, which decideAnswer reads through labelOf. The reading rules are
// answer-reading-decide.spec.ts's, so readingOf is left unset: it yields no reading here.
const LABELS: Record<string, string> = {
  "A: the object store, costs more": "A",
  "B: the local disk, costs less": "B",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(optionNameOf).mockImplementation((option) => LABELS[option] ?? "");
  vi.mocked(optionNamed).mockImplementation((options, name) =>
    options.find((option) => LABELS[option] === name.toUpperCase()),
  );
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
  vi.mocked(isRejectAnswer).mockImplementation((body) =>
    body.includes("Rejected: the decision closes as not planned."),
  );
  vi.mocked(unblockInputOf).mockReturnValue(UNBLOCK_INPUT);
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set<number>(),
    ready: new Set<number>(),
  });
  vi.mocked(resumeOf).mockReturnValue({});
});

describe("decideAnswer closes the decision on approve or option X", () => {
  it("approve closes the decision on its recommendation, naming it in the comment", () => {
    const action = decideAnswer(input());

    expect(action).toEqual({
      outcome: "close",
      issue: DECISION,
      comment: `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.\nUnblocks no open issue.\nDirectly ready: none.`,
      dependents: [],
      ready: [],
    });
  });

  it("option B closes the decision naming B and its text", () => {
    const action = decideAnswer(input({ comments: [owner("option B", T1)] }));

    expect(action).toMatchObject({
      outcome: "close",
      comment: `${SENDER}\nAnswered: option B, so the decision closes on B: the local disk, costs less.\nUnblocks no open issue.\nDirectly ready: none.`,
    });
  });

  it("an option letter in any case closes on the brief's own letter", () => {
    const action = decideAnswer(input({ comments: [owner("option b", T1)] }));

    expect(action).toMatchObject({
      outcome: "close",
      comment: `${SENDER}\nAnswered: option B, so the decision closes on B: the local disk, costs less.\nUnblocks no open issue.\nDirectly ready: none.`,
    });
  });

  it("the comment lists every transitive dependent and the directly ready ones from the unblock counter", () => {
    vi.mocked(unblockOf).mockReturnValue({
      dependents: new Set([7, 5, 6]),
      ready: new Set([5]),
    });

    const action = decideAnswer(input());

    expect(unblockOf).toHaveBeenCalledWith(DECISION, UNBLOCK_INPUT);
    expect(action).toEqual({
      outcome: "close",
      issue: DECISION,
      comment: `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.\nUnblocks 3 open issues transitively: #5, #6, #7.\nDirectly ready: #5.`,
      dependents: [5, 6, 7],
      ready: [5],
    });
  });
});

describe("decideAnswer reports the other reply classes as not handled yet", () => {
  it.each([
    ["maybe, check the flag", "free-text"],
    ["approve all", "approve-all"],
  ])("a %s reply is not handled yet and closes nothing", (body, label) => {
    const action = decideAnswer(input({ comments: [owner(body, T1)] }));

    expect(action).toEqual({
      outcome: "not-handled",
      issue: DECISION,
      message: `Not handled yet: the owner's ${label} reply on #2300 closes nothing; only approve and option <X> close a decision.`,
    });
  });
});

describe("decideAnswer yields nothing for a comment it must not act on", () => {
  it("a tagged comment with approval syntax yields nothing and is never read as a reply", () => {
    const tagged = `${SENDER.replace("decision answer", "decision make")}\napprove flag: on`;

    const action = decideAnswer(input({ comments: [owner(tagged, T1)] }));

    expect(action).toEqual({
      outcome: "none",
      reason: "no owner reply on #2300 yet, so nothing is answered",
    });
    expect(classifyDecisionReply).not.toHaveBeenCalledWith(
      tagged,
      DECISION,
      T1,
    );
  });

  it("no owner reply yields nothing and closes nothing", () => {
    const action = decideAnswer(input({ comments: [] }));

    expect(action).toEqual({
      outcome: "none",
      reason: "no owner reply on #2300 yet, so nothing is answered",
    });
  });

  it("a closed decision yields nothing, so a rerun after the close posts nothing", () => {
    const action = decideAnswer(input({ state: "closed" }));

    expect(action).toEqual({
      outcome: "none",
      reason: "#2300 is already closed, so there is no reply to act on",
    });
    expect(signedBody).not.toHaveBeenCalled();
  });

  it("a body that is no decision brief yields nothing", () => {
    const action = decideAnswer(input({ brief: undefined }));

    expect(action).toEqual({
      outcome: "none",
      reason: "#2300 carries no decision brief, so no reply closes it",
    });
  });
});

describe("decideAnswer is idempotent and refuses what it cannot sign", () => {
  it("an already-posted answer posts nothing new and only closes the issue still open", () => {
    const posted = owner(
      `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.`,
      T2,
    );

    const action = decideAnswer(
      input({ comments: [owner("approve", T1), posted] }),
    );

    expect(action).toEqual({
      outcome: "close",
      issue: DECISION,
      comment: undefined,
      dependents: [],
      ready: [],
    });
    expect(signedBody).not.toHaveBeenCalled();
  });

  it("an option the brief does not name is refused, naming the options it has", () => {
    const action = decideAnswer(input({ comments: [owner("option C", T1)] }));

    expect(action).toEqual({
      outcome: "refused",
      reason:
        "The reply names option C, which is not one of #2300's options (A, B): reply with one of them.",
    });
  });

  it("a sender line the environment cannot name refuses the answer, with the reason", () => {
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

describe("decideAnswer does not read a reject's notice on a dependent as an answer", () => {
  it("a dependent decision carrying only the notice of a rejected decision is not closed: with no owner reply it is left open", () => {
    const notice = owner(
      `${SENDER}\nRejected: #2300 (Which store holds the backups?) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.`,
      T2,
    );

    const action = decideAnswer(input({ issue: 2301, comments: [notice] }));

    expect(action).toEqual({
      outcome: "none",
      reason: "no owner reply on #2301 yet, so nothing is answered",
    });
    expect(rejectOf).not.toHaveBeenCalled();
    expect(signedBody).not.toHaveBeenCalled();
  });
});

describe("decideAnswer reads a posted answer against the owner's latest reply", () => {
  it("an answer newer than the latest owner reply closes without a new comment, even after an earlier reject", () => {
    const posted = owner(
      `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.`,
      T3,
    );

    const action = decideAnswer(
      input({ comments: [owner("reject", T1), owner("approve", T2), posted] }),
    );

    expect(action).toEqual({
      outcome: "close",
      issue: DECISION,
      comment: undefined,
      dependents: [],
      ready: [],
    });
    expect(signedBody).not.toHaveBeenCalled();
  });

  it("a reopened decision with a later option reply is answered again with a new comment", () => {
    const posted = owner(
      `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.`,
      T2,
    );

    const action = decideAnswer(
      input({
        comments: [owner("approve", T1), posted, owner("option B", T3)],
      }),
    );

    expect(action).toMatchObject({
      outcome: "close",
      comment: `${SENDER}\nAnswered: option B, so the decision closes on B: the local disk, costs less.\nUnblocks no open issue.\nDirectly ready: none.`,
    });
  });
});
