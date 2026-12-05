import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { liftOf, resumeOf, type AnswerLabels } from "./answer-hold.js";
import {
  decideAnswer,
  type AnswerComment,
  type AnswerInput,
} from "./answer.js";
import { isRejectAnswer } from "./answer-reject.js";
import {
  latestReply,
  namedOptionOf,
  optionNameOf,
  optionNamed,
  readingOf,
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
  latestReply: vi.fn(),
  namedOptionOf: vi.fn(),
  optionNameOf: vi.fn(),
  optionNamed: vi.fn(),
  readingOf: vi.fn(),
  recordAgreesWith: vi.fn(),
  spawnOf: vi.fn(() => ({ outcome: "spawn", issue: 2300 })),
}));
vi.mock("./post.js", () => ({ READING_COMMAND: "decision post reading" }));

const DECISION = 2300;
const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const T3 = "2026-11-29T12:00:00.000Z";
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
    latestIs({ kind: "approve" }, T3);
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
