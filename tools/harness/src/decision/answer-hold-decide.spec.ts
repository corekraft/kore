import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import {
  holdOf,
  liftOf,
  questionOf,
  resumeOf,
  type AnswerLabels,
} from "./answer-hold.js";
import {
  decideAnswer,
  type AnswerComment,
  type AnswerInput,
} from "./answer.js";
import { isRejectAnswer } from "./answer-reject.js";
import {
  namedOptionOf,
  optionNameOf,
  optionNamed,
  readingOf,
} from "./answer-reading.js";
import type { DecisionBrief } from "./brief.js";
import { READING_COMMAND } from "./post.js";

// decideAnswer dispatches a hold, a question and a pause lift to answer-hold.ts, so those are mocked here
// with the rest of the answer's collaborators: this spec tests only what decideAnswer hands over and returns.

// The option readers reach this spec through answer-reading.ts's re-export of option-name.ts, which option-name.spec.ts tests.
vi.mock("./option-name.js");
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
vi.mock("./answer-reading.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./answer-reading.js")>()),
  namedOptionOf: vi.fn(),
  optionNameOf: vi.fn(),
  optionNamed: vi.fn(),
  readingOf: vi.fn(),
  spawnOf: vi.fn(() => ({ outcome: "spawn", issue: 2300 })),
}));
vi.mock("./answer-researcher.js");
vi.mock("./post.js", () => ({ READING_COMMAND: "decision post reading" }));

const DECISION = 2300;
const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const T3 = "2026-11-29T12:00:00.000Z";
const SENDER = `sender: the main session (${ANSWER_COMMAND})`;
const UNBLOCK_INPUT = { edges: [], open: new Set<number>() };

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

/** The owner's replies the classifier reads, keyed by the trimmed body. */
const REPLIES: Record<string, DecisionReply> = {
  approve: { kind: "approve" },
  hold: { kind: "hold" },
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
    readingRules: true,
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
  vi.mocked(isRejectAnswer).mockImplementation((body) =>
    body.includes("Rejected: the decision closes as not planned."),
  );
  vi.mocked(optionNameOf).mockImplementation((option) => option.charAt(0));
  vi.mocked(optionNamed).mockImplementation((options, name) =>
    options.find((option) => option.charAt(0) === name.toUpperCase()),
  );
  vi.mocked(unblockInputOf).mockReturnValue(UNBLOCK_INPUT);
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set<number>(),
    ready: new Set<number>(),
  });
  vi.mocked(resumeOf).mockReturnValue({});
});

describe("decideAnswer hands a hold to holdOf, with the owner's reply time", () => {
  it("a hold reply is answered by holdOf, which is given the reply's own time", () => {
    const held: AnswerLabels = {
      outcome: "labels",
      issue: DECISION,
      comment: undefined,
      add: ["decision:one-way-wait"],
      remove: [],
      message: "held",
    };
    vi.mocked(holdOf).mockReturnValueOnce(held);

    const action = decideAnswer(input({ comments: [owner("hold", T1)] }));

    expect(holdOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: DECISION }),
      Date.parse(T1),
    );
    expect(action).toBe(held);
  });

  it("a hold on a decision already answered is held afresh, since the owner replied after that answer", () => {
    const posted = owner(
      `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.`,
      T2,
    );
    vi.mocked(holdOf).mockReturnValueOnce({
      outcome: "none",
      reason: "held",
    });

    decideAnswer(
      input({ comments: [owner("approve", T1), posted, owner("hold", T3)] }),
    );

    expect(holdOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: DECISION }),
      Date.parse(T3),
    );
    expect(signedBody).not.toHaveBeenCalled();
  });
});

describe("decideAnswer hands a question to questionOf, and never to holdOf", () => {
  it("a question reply is answered by questionOf, which holds nothing of holdOf's", () => {
    const paused: AnswerLabels = {
      outcome: "labels",
      issue: DECISION,
      comment: undefined,
      add: ["decision:paused"],
      remove: [],
      message: "paused",
    };
    vi.mocked(questionOf).mockReturnValueOnce(paused);

    const action = decideAnswer(
      input({ comments: [owner("approve", T1), owner("is it safe?", T2)] }),
    );

    expect(questionOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: DECISION }),
    );
    expect(holdOf).not.toHaveBeenCalled();
    expect(action).toBe(paused);
  });
});

describe("decideAnswer lifts a pause on the owner's non-question reply", () => {
  it("a free-text reply on a paused decision spawns its researcher and carries the lift in the same action, since the reply is not a question", () => {
    vi.mocked(resumeOf).mockReturnValue({ resume: true });

    const action = decideAnswer(
      input({
        readingRules: true,
        comments: [owner("maybe, check the flag", T1)],
      }),
    );

    expect(liftOf).not.toHaveBeenCalled();
    expect(action).toMatchObject({
      outcome: "spawn",
      issue: DECISION,
      resume: true,
    });
  });
});

describe("decideAnswer resumes a paused decision's close, so the pause is lifted before it closes", () => {
  it("an approve on a paused decision closes with resume", () => {
    vi.mocked(resumeOf).mockReturnValue({ resume: true });

    expect(decideAnswer(input())).toMatchObject({
      outcome: "close",
      resume: true,
    });
  });

  it("an answer already posted on a paused decision closes with resume too, and no new comment", () => {
    vi.mocked(resumeOf).mockReturnValue({ resume: true });
    const posted = owner(
      `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.`,
      T2,
    );

    expect(
      decideAnswer(input({ comments: [owner("approve", T1), posted] })),
    ).toMatchObject({ outcome: "close", comment: undefined, resume: true });
  });
});

describe("decideAnswer lifts a paused one-way decision's pause on its reading, and closes a paused decision on its approve or two-way reading (#2259)", () => {
  const READING = owner(
    `sender: the main session (${READING_COMMAND})\nread as option B with X capped; acting on it`,
    T2,
  );
  const FREE = owner("maybe, check the flag", T1);
  const FOUND = { body: READING.body, at: Date.parse(T2) };

  it("a two-way reading on a paused decision closes with resume, and liftOf is not used", () => {
    vi.mocked(resumeOf).mockReturnValue({ resume: true });
    vi.mocked(readingOf).mockReturnValue(FOUND);
    vi.mocked(namedOptionOf).mockReturnValue("B");

    expect(
      decideAnswer(input({ twoWay: true, comments: [FREE, READING] })),
    ).toMatchObject({ outcome: "close", resume: true });
    expect(liftOf).not.toHaveBeenCalled();
  });

  it("a one-way reading on a paused decision closes nothing, but lifts the pause now, since the owner's reply is not a question", () => {
    const WAITING =
      "#2300 is one-way, so its reading waits for an untagged approve that follows it";
    const lift: AnswerLabels = {
      outcome: "labels",
      issue: DECISION,
      comment: undefined,
      add: [],
      remove: ["decision:paused"],
      message: `${WAITING}. Its pause is lifted: decision:paused is removed.`,
    };
    vi.mocked(readingOf).mockReturnValue(FOUND);
    vi.mocked(namedOptionOf).mockReturnValue("B");
    vi.mocked(liftOf).mockReturnValueOnce(lift);

    const action = decideAnswer(
      input({ twoWay: false, comments: [FREE, READING] }),
    );

    expect(liftOf).toHaveBeenCalledWith(expect.anything(), lift.message);
    expect(action).toEqual({ ...lift, note: WAITING });
    expect(signedBody).not.toHaveBeenCalled();
    expect(resumeOf).not.toHaveBeenCalled();
  });

  it("a one-way reading on an unpaused decision still does nothing: liftOf names no pause to lift", () => {
    vi.mocked(readingOf).mockReturnValue(FOUND);
    vi.mocked(namedOptionOf).mockReturnValue("B");
    vi.mocked(liftOf).mockReturnValueOnce(undefined);

    expect(
      decideAnswer(input({ twoWay: false, comments: [FREE, READING] })),
    ).toEqual({
      outcome: "none",
      reason:
        "#2300 is one-way, so its reading waits for an untagged approve that follows it",
    });
  });

  it("an untagged approve after a one-way reading on a paused decision closes with resume", () => {
    vi.mocked(resumeOf).mockReturnValue({ resume: true });
    vi.mocked(readingOf).mockReturnValue(FOUND);
    vi.mocked(namedOptionOf).mockReturnValue("B");

    expect(
      decideAnswer(
        input({
          twoWay: false,
          comments: [FREE, READING, owner("approve", T3)],
        }),
      ),
    ).toMatchObject({ outcome: "close", resume: true });
  });
});

describe("decideAnswer reads a hold comment this command posted as no answer", () => {
  it("an approve after a hold comment closes afresh with a new comment, since the hold is no answer", () => {
    const held = owner(
      `${SENDER}\nHeld: the decision is a one-way wait, so it will not take its default.`,
      T2,
    );

    expect(
      decideAnswer(input({ comments: [owner("approve", T1), held] })),
    ).toMatchObject({
      outcome: "close",
      comment: expect.stringContaining("Answered: approve"),
    });
  });
});
