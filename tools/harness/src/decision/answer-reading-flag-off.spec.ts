import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import { liftOf, resumeOf, type AnswerLabels } from "./answer-hold.js";
import {
  decideAnswer,
  type AnswerComment,
  type AnswerInput,
} from "./answer.js";
import { isRejectAnswer } from "./answer-reject.js";
import {
  labelOf,
  namedOptionOf,
  readingOf,
  spawnOf,
  type ReadingAt,
} from "./answer-reading.js";
import type { DecisionBrief } from "./brief.js";
import { READING_COMMAND } from "./post.js";

// decideAnswer with decision-free-text-readback off (#2259) while decision-two-way-check is on: the reading rules
// do not act, so the answer is main's. An approve closes on the recommendation, free text is reported not handled
// yet (and lifts a pause), and no researcher is spawned. The collaborators are mocked, so this spec tests only what
// decideAnswer hands over and returns.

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
  labelOf: vi.fn(),
  namedOptionOf: vi.fn(),
  optionNameOf: vi.fn(),
  optionNamed: vi.fn(),
  readingOf: vi.fn(),
  spawnOf: vi.fn(),
}));
vi.mock("./post.js", () => ({
  READING_COMMAND: "decision post reading",
}));

const DECISION = 2300;
const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const T3 = "2026-11-29T12:00:00.000Z";
const SENDER = `sender: the main session (${ANSWER_COMMAND})`;
const READING_SENDER = `sender: the main session (${READING_COMMAND})`;
const READ_AS_B = "read as option B with X capped; acting on it";
const UNBLOCK_INPUT = { edges: [], open: new Set<number>() };
const FREE_TEXT = "maybe, check the flag";
const NOT_HANDLED =
  "Not handled yet: the owner's free-text reply on #2300 closes nothing; only approve and option <X> close a decision.";
const APPROVE_CLOSE = `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.\nUnblocks no open issue.\nDirectly ready: none.`;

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
  [FREE_TEXT]: { kind: "free-text" },
};

function owner(body: string, at: string): AnswerComment {
  return { body, at };
}

function reading(text: string, at: string): AnswerComment {
  return owner(`${READING_SENDER}\n${text}`, at);
}

/** Makes readingOf return a reading naming option B, so the reading rules would close on it if they acted. */
function readingNamesB(at: string): void {
  const found: ReadingAt = {
    body: reading(READ_AS_B, at).body,
    at: Date.parse(at),
  };
  vi.mocked(readingOf).mockReturnValue(found);
  vi.mocked(namedOptionOf).mockReturnValue("B");
}

function input(overrides: Partial<AnswerInput> = {}): AnswerInput {
  return {
    issue: DECISION,
    state: "open",
    brief: BRIEF,
    comments: [owner(FREE_TEXT, T1)],
    graph: [],
    env: {},
    twoWay: true,
    readingRules: false,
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
  vi.mocked(isRejectAnswer).mockReturnValue(false);
  vi.mocked(labelOf).mockImplementation((option) => option.charAt(0));
  vi.mocked(unblockInputOf).mockReturnValue(UNBLOCK_INPUT);
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set<number>(),
    ready: new Set<number>(),
  });
  vi.mocked(resumeOf).mockReturnValue({});
});

describe("decideAnswer with decision-free-text-readback off, and decision-two-way-check on, closes an approve on the recommendation (#2259)", () => {
  it("an approve after a reading closes on the recommendation, not on the option the reading names", () => {
    readingNamesB(T2);

    const action = decideAnswer(
      input({
        comments: [
          owner(FREE_TEXT, T1),
          reading(READ_AS_B, T2),
          owner("approve", T3),
        ],
      }),
    );

    expect(action).toEqual({
      outcome: "close",
      issue: DECISION,
      comment: APPROVE_CLOSE,
      dependents: [],
      ready: [],
    });
  });

  it("an approve closes on the recommendation even on a two-way decision, since the flag alone turns the reading rules on", () => {
    readingNamesB(T2);

    const action = decideAnswer(
      input({
        twoWay: true,
        comments: [
          owner(FREE_TEXT, T1),
          reading(READ_AS_B, T2),
          owner("approve", T3),
        ],
      }),
    );

    expect(action).toEqual({
      outcome: "close",
      issue: DECISION,
      comment: APPROVE_CLOSE,
      dependents: [],
      ready: [],
    });
  });
});

describe("decideAnswer with decision-free-text-readback off, and decision-two-way-check on, reports free text as not handled yet (#2259)", () => {
  it("free text with no reading after it is not handled yet, and starts no researcher, since the readback flag is off", () => {
    const action = decideAnswer(input({ comments: [owner(FREE_TEXT, T1)] }));

    expect(action).toEqual({
      outcome: "not-handled",
      issue: DECISION,
      message: NOT_HANDLED,
    });
    expect(spawnOf).not.toHaveBeenCalled();
  });

  it("free text with no reading on a paused decision lifts the pause and starts no researcher, as on main", () => {
    const lift: AnswerLabels = {
      outcome: "labels",
      issue: DECISION,
      comment: undefined,
      add: [],
      remove: ["decision:paused"],
      message: `${NOT_HANDLED} Its pause is lifted: decision:paused is removed.`,
    };
    vi.mocked(liftOf).mockReturnValueOnce(lift);

    const action = decideAnswer(input({ comments: [owner(FREE_TEXT, T1)] }));

    expect(action).toEqual({ ...lift, note: NOT_HANDLED });
    expect(spawnOf).not.toHaveBeenCalled();
  });

  it("free text after a reading is not handled yet on a two-way decision, since the flag is off", () => {
    readingNamesB(T2);

    const action = decideAnswer(
      input({
        twoWay: true,
        comments: [owner(FREE_TEXT, T1), reading(READ_AS_B, T2)],
      }),
    );

    expect(action).toEqual({
      outcome: "not-handled",
      issue: DECISION,
      message: NOT_HANDLED,
    });
    expect(spawnOf).not.toHaveBeenCalled();
  });

  it("free text after a reading on a paused decision lifts the pause and is not handled yet, as on main", () => {
    readingNamesB(T2);
    const lift: AnswerLabels = {
      outcome: "labels",
      issue: DECISION,
      comment: undefined,
      add: [],
      remove: ["decision:paused"],
      message: `${NOT_HANDLED} Its pause is lifted: decision:paused is removed.`,
    };
    vi.mocked(liftOf).mockReturnValueOnce(lift);

    const action = decideAnswer(
      input({ comments: [owner(FREE_TEXT, T1), reading(READ_AS_B, T2)] }),
    );

    expect(liftOf).toHaveBeenCalledWith(expect.anything(), lift.message);
    expect(action).toEqual({ ...lift, note: NOT_HANDLED });
    expect(spawnOf).not.toHaveBeenCalled();
  });
});
