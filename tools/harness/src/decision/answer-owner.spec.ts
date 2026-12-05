import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { decideAnswer, type AnswerInput } from "./answer.js";
import type { DecisionBrief } from "./brief.js";
import { isRejectAnswer, rejectOf } from "./answer-reject.js";
import { resumeOf } from "./answer-hold.js";

vi.mock("../ledger/index.js", () => ({ classifyDecisionReply: vi.fn() }));
vi.mock("./answer-reading.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./answer-reading.js")>()),
  namedOptionOf: vi.fn(),
  optionNameOf: vi.fn(),
  optionNamed: vi.fn(),
  readingOf: vi.fn(),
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

const REPLIES: Record<string, DecisionReply> = {
  approve: { kind: "approve" },
  reject: { kind: "reject" },
  hold: { kind: "hold" },
};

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

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(classifyDecisionReply).mockImplementation(
    (body) => REPLIES[body.trim()],
  );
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

describe("decideAnswer acts only on replies the owner login wrote", () => {
  it("an approve written by another login closes nothing", () => {
    const action = decideAnswer(
      input({ comments: [{ body: "approve", at: T1, login: OTHER }] }),
    );

    expect(action).toEqual({
      outcome: "none",
      reason: "no owner reply on #2300 yet, so nothing is answered",
    });
  });

  it("an approve whose author could not be read closes nothing", () => {
    const action = decideAnswer(
      input({ comments: [{ body: "approve", at: T1, login: "" }] }),
    );

    expect(action.outcome).toBe("none");
  });

  it("a hold written by another login does not put the decision on hold", () => {
    const action = decideAnswer(
      input({ comments: [{ body: "hold", at: T1, login: OTHER }] }),
    );

    expect(action.outcome).toBe("none");
  });

  it("a reject written by another login does not reject the decision", () => {
    const action = decideAnswer(
      input({ comments: [{ body: "reject", at: T1, login: OTHER }] }),
    );

    expect(action.outcome).toBe("none");
  });

  it("the owner's approve still answers the decision when another login replies after it", () => {
    const action = decideAnswer(
      input({
        comments: [
          { body: "approve", at: T1, login: OWNER },
          { body: "reject", at: T2, login: OTHER },
        ],
      }),
    );

    expect(action).toMatchObject({
      outcome: "close",
      comment: expect.stringContaining("Answered: approve"),
    });
  });
});

describe("decideAnswer replays a recorded answer only where an owner reply stands behind it", () => {
  it("a recorded answer with no owner reply behind it is not replayed", () => {
    const action = decideAnswer(
      input({
        comments: [{ body: RECORDED_APPROVE, at: T1, login: OTHER }],
      }),
    );

    expect(action).toEqual({
      outcome: "none",
      reason: "no owner reply on #2300 yet, so nothing is answered",
    });
  });

  it("a recorded rejection is not replayed over an owner approve", () => {
    vi.mocked(rejectOf).mockReturnValue({
      outcome: "refused",
      reason: "rejected",
    });
    const action = decideAnswer(
      input({
        comments: [
          { body: "approve", at: T1, login: OWNER },
          { body: RECORDED_REJECT, at: T2, login: OTHER },
        ],
      }),
    );

    expect(action).toMatchObject({
      outcome: "close",
      comment: expect.stringContaining("Answered: approve"),
    });
  });

  it("a recorded approve is not replayed over an owner hold", () => {
    const action = decideAnswer(
      input({
        comments: [
          { body: "hold", at: T1, login: OWNER },
          { body: RECORDED_APPROVE, at: T2, login: OTHER },
        ],
      }),
    );

    expect(action?.outcome).not.toBe("close");
  });
});
