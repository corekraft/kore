import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { decideAnswer, type AnswerInput } from "./answer.js";
import type { DecisionBrief } from "./brief.js";
import { isRejectAnswer } from "./answer-reject.js";
import { holdOf, resumeOf } from "./answer-hold.js";
import { latestReply, recordAgreesWith } from "./answer-reading.js";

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
vi.mock("../queue/index.js", () => ({
  unblockInputOf: vi.fn(),
  unblockOf: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
  signedBody: vi.fn(),
}));

const DECISION = 2300;
const OWNER = "corekraft-owner";
const OTHER = "another-account";
const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const T3 = "2026-11-29T12:00:00.000Z";

const UNMATCHED =
  "The answer recorded on #2300 matches no owner reply on #2300, so nothing is closed and no older reply is acted on: rerun `harness decision approve-all` to close a decision it recorded, or post an owner reply on #2300 to answer it afresh.";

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

const RECORDED_APPROVE =
  "sender: the main session (decision answer)\nAnswered: approve, so the decision closes on its recommendation, A.";
const RECORDED_REJECT =
  "sender: the main session (decision answer)\nRejected: the decision closes as not planned.";

function input(overrides: Partial<AnswerInput> = {}): AnswerInput {
  return {
    issue: DECISION,
    state: "open",
    brief: BRIEF,
    owner: OWNER,
    comments: [{ body: "approve", at: T1, login: OWNER }],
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
  vi.mocked(isRejectAnswer).mockImplementation((body) =>
    body.includes("Rejected: the decision closes as not planned."),
  );
  vi.mocked(readSender).mockImplementation((body) => {
    const match = /^sender: [^\n(]*\(([^)\n]+)\)/.exec(body);
    return match === null ? undefined : { command: match[1] ?? "" };
  });
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `sender: the main session (${command})\n${body}`,
  }));
  vi.mocked(unblockInputOf).mockReturnValue({
    edges: [],
    open: new Set<number>(),
  });
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set<number>(),
    ready: new Set<number>(),
  });
  vi.mocked(resumeOf).mockReturnValue({});
});

describe("decideAnswer leaves a recorded answer that no owner reply matches untouched", () => {
  it("a recorded answer with no owner reply behind it is refused, naming the approve all", () => {
    vi.mocked(latestReply).mockReturnValue(undefined);

    const action = decideAnswer(
      input({ comments: [{ body: RECORDED_APPROVE, at: T2, login: OTHER }] }),
    );

    expect(action).toEqual({ outcome: "refused", reason: UNMATCHED });
  });

  it("a recorded answer newer than an owner hold is refused, and no hold is posted over it", () => {
    latestIs({ kind: "hold" }, T1);
    vi.mocked(recordAgreesWith).mockReturnValue(false);

    const action = decideAnswer(
      input({ comments: [{ body: RECORDED_APPROVE, at: T2, login: OTHER }] }),
    );

    expect(action).toEqual({ outcome: "refused", reason: UNMATCHED });
    expect(holdOf).not.toHaveBeenCalled();
  });

  it("a recorded rejection newer than the owner's approve is refused, and the approve is not acted on", () => {
    latestIs({ kind: "approve" }, T1);
    vi.mocked(recordAgreesWith).mockReturnValue(false);

    const action = decideAnswer(
      input({ comments: [{ body: RECORDED_REJECT, at: T2, login: OTHER }] }),
    );

    expect(action).toEqual({ outcome: "refused", reason: UNMATCHED });
  });

  it("a recorded answer the owner's latest reply agrees with closes with no new comment", () => {
    latestIs({ kind: "approve" }, T1);
    vi.mocked(recordAgreesWith).mockReturnValue(true);

    const action = decideAnswer(
      input({ comments: [{ body: RECORDED_APPROVE, at: T2, login: OTHER }] }),
    );

    expect(action).toMatchObject({ outcome: "close", comment: undefined });
  });

  it("an owner reply newer than the recorded answer is acted on, not the record", () => {
    latestIs({ kind: "approve" }, T2);
    vi.mocked(recordAgreesWith).mockReturnValue(false);

    const action = decideAnswer(
      input({ comments: [{ body: RECORDED_APPROVE, at: T1, login: OTHER }] }),
    );

    expect(action).toMatchObject({
      outcome: "close",
      comment: expect.stringContaining("Answered: approve"),
    });
  });
});

describe("decideAnswer posts nothing new over a recorded answer the owner's reply agrees with", () => {
  it("an already-posted answer posts nothing new and only closes the issue still open", () => {
    latestIs({ kind: "approve" }, T1);
    vi.mocked(recordAgreesWith).mockReturnValue(true);

    const action = decideAnswer(
      input({
        comments: [
          { body: "approve", at: T1, login: OWNER },
          { body: RECORDED_APPROVE, at: T2, login: OWNER },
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
    expect(signedBody).not.toHaveBeenCalled();
  });

  it("an answer newer than the owner's latest reply closes without a new comment, even after an earlier reject", () => {
    latestIs({ kind: "approve" }, T2);
    vi.mocked(recordAgreesWith).mockReturnValue(true);

    const action = decideAnswer(
      input({
        comments: [
          { body: "reject", at: T1, login: OWNER },
          { body: "approve", at: T2, login: OWNER },
          { body: RECORDED_APPROVE, at: T3, login: OWNER },
        ],
      }),
    );

    expect(action).toMatchObject({
      outcome: "close",
      comment: undefined,
    });
    expect(signedBody).not.toHaveBeenCalled();
  });
});

describe("decideAnswer with no recorded answer and no owner reply", () => {
  it("yields nothing and closes nothing", () => {
    vi.mocked(latestReply).mockReturnValue(undefined);

    const action = decideAnswer(input({ comments: [] }));

    expect(action).toEqual({
      outcome: "none",
      reason: "no owner reply on #2300 yet, so nothing is answered",
    });
  });
});
