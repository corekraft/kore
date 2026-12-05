import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import { resumeOf } from "./answer-hold.js";
import {
  decideAnswer,
  type AnswerComment,
  type AnswerInput,
} from "./answer.js";
import { isRejectAnswer } from "./answer-reject.js";
import {
  labelOf,
  latestReply,
  namedOptionOf,
  optionNameOf,
  optionNamed,
  readingOf,
  recordAgreesWith,
  type ReadingAt,
} from "./answer-reading.js";
import type { DecisionBrief } from "./brief.js";
import { READING_COMMAND } from "./post.js";

vi.mock("./option-name.js");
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
  latestReply: vi.fn(),
  namedOptionOf: vi.fn(),
  optionNameOf: vi.fn(),
  optionNamed: vi.fn(),
  readingOf: vi.fn(),
  recordAgreesWith: vi.fn(),
  spawnOf: vi.fn(() => ({ outcome: "spawn", issue: 2300 })),
}));
vi.mock("./answer-researcher.js");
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
const READ_CLOSE = `${SENDER}\nAnswered: the reading on #2300 reads option B, so the decision closes on B: the local disk, costs less.\nUnblocks no open issue.\nDirectly ready: none.`;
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

const LETTERS: Record<string, string> = {
  "A: the object store, costs more": "A",
  "B: the local disk, costs less": "B",
};

function owner(body: string, at: string): AnswerComment {
  return { body, at, login: "corekraft-owner" };
}

function reading(text: string, at: string): AnswerComment {
  return owner(`${READING_SENDER}\n${text}`, at);
}

function readingNames(text: string, at: string, option: string | undefined) {
  const found: ReadingAt = {
    body: reading(text, at).body,
    at: Date.parse(at),
  };
  vi.mocked(readingOf).mockReturnValue(found);
  vi.mocked(namedOptionOf).mockReturnValue(option);
}

function input(overrides: Partial<AnswerInput> = {}): AnswerInput {
  return {
    issue: DECISION,
    state: "open",
    brief: BRIEF,
    owner: "corekraft-owner",
    comments: [owner(FREE_TEXT, T1)],
    graph: [],
    env: {},
    twoWay: true,
    readingRules: true,
    ...overrides,
  };
}

function latestIs(reply: DecisionReply, at: string): void {
  vi.mocked(latestReply).mockReturnValue({ reply, at: Date.parse(at) });
}

beforeEach(() => {
  vi.resetAllMocks();
  latestIs({ kind: "free-text" }, T1);
  vi.mocked(readSender).mockImplementation((body) => {
    const match = /^sender: [^\n(]*\(([^)\n]+)\)/.exec(body);
    return match === null ? undefined : { command: match[1] ?? "" };
  });
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `sender: the main session (${command})\n${body}`,
  }));
  vi.mocked(isRejectAnswer).mockReturnValue(false);
  vi.mocked(labelOf).mockImplementation((option) => LETTERS[option] ?? "");
  vi.mocked(optionNameOf).mockImplementation((option) => LETTERS[option] ?? "");
  vi.mocked(optionNamed).mockImplementation((options, name) =>
    options.find((option) => LETTERS[option] === name.toUpperCase()),
  );
  vi.mocked(unblockInputOf).mockReturnValue(UNBLOCK_INPUT);
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set<number>(),
    ready: new Set<number>(),
  });
  vi.mocked(resumeOf).mockReturnValue({});
});

describe("decideAnswer closes a two-way decision on the option its reading names", () => {
  it("a two-way decision closes on the option its reading names, on the next run", () => {
    readingNames(READ_AS_B, T2, "B");

    const action = decideAnswer(
      input({ comments: [owner(FREE_TEXT, T1), reading(READ_AS_B, T2)] }),
    );

    expect(action).toEqual({
      outcome: "close",
      issue: DECISION,
      comment: READ_CLOSE,
      dependents: [],
      ready: [],
    });
  });

  it("a rerun after the reading's answer is posted closes with no new comment", () => {
    readingNames(READ_AS_B, T2, "B");
    vi.mocked(recordAgreesWith).mockReturnValue(true);

    const action = decideAnswer(
      input({
        comments: [
          owner(FREE_TEXT, T1),
          reading(READ_AS_B, T2),
          owner(READ_CLOSE, T3),
        ],
      }),
    );

    expect(action).toEqual({
      outcome: "close",
      issue: DECISION,
      comment: undefined,
      dependents: [],
      ready: [],
    });
  });

  it("a reading that names no option of the brief is refused, and names the options it could name", () => {
    readingNames("read it with care", T2, undefined);

    const action = decideAnswer(
      input({
        comments: [owner(FREE_TEXT, T1), reading("read it with care", T2)],
      }),
    );

    expect(action).toEqual({
      outcome: "refused",
      reason:
        "The reading on #2300 names no option, so nothing closes on it: post a reading that says read as option <X> with one of the options (A, B), then rerun.",
    });
  });

  it("a reading that names an option the brief does not have is refused, and names the options", () => {
    readingNames("read as option C with X capped", T2, "C");

    const action = decideAnswer(
      input({
        comments: [
          owner(FREE_TEXT, T1),
          reading("read as option C with X capped", T2),
        ],
      }),
    );

    expect(action).toEqual({
      outcome: "refused",
      reason:
        "The reading on #2300 reads option C, which is not one of #2300's options (A, B): post a reading that reads one of them, then rerun.",
    });
  });
});

describe("decideAnswer waits on a one-way decision's reading for an untagged approve", () => {
  it("a one-way decision with a reading does nothing until an untagged approve follows it", () => {
    readingNames(READ_AS_B, T2, "B");

    const action = decideAnswer(
      input({
        twoWay: false,
        comments: [owner(FREE_TEXT, T1), reading(READ_AS_B, T2)],
      }),
    );

    expect(action).toEqual({
      outcome: "none",
      reason:
        "#2300 is one-way, so its reading waits for an untagged approve that follows it",
    });
    expect(signedBody).not.toHaveBeenCalled();
  });

  it("an untagged approve after the reading closes the one-way decision on the option the reading names", () => {
    latestIs({ kind: "approve" }, T3);
    readingNames(READ_AS_B, T2, "B");

    const action = decideAnswer(
      input({
        twoWay: false,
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
      comment: READ_CLOSE,
      dependents: [],
      ready: [],
    });
  });
});

describe("decideAnswer falls back when no reading qualifies (#2259)", () => {
  it("an approve posted before the reading closes on the recommendation, not on the reading", () => {
    latestIs({ kind: "approve" }, T2);
    vi.mocked(readingOf).mockReturnValue(undefined);

    const action = decideAnswer(
      input({
        comments: [
          owner(FREE_TEXT, T1),
          owner("approve", T2),
          reading(READ_AS_B, T3),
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

  it("a reading posted before the latest free-text reply is never acted on, and the free text starts one researcher to read it back", () => {
    latestIs({ kind: "free-text" }, T2);
    vi.mocked(readingOf).mockReturnValue(undefined);

    const action = decideAnswer(
      input({ comments: [reading(READ_AS_B, T1), owner(FREE_TEXT, T2)] }),
    );

    expect(action).toMatchObject({ outcome: "spawn", issue: DECISION });
  });

  it("a reading with no owner reply before it yields nothing", () => {
    vi.mocked(latestReply).mockReturnValue(undefined);
    const action = decideAnswer(input({ comments: [reading(READ_AS_B, T1)] }));

    expect(action).toEqual({
      outcome: "none",
      reason: "no owner reply on #2300 yet, so nothing is answered",
    });
  });
});
