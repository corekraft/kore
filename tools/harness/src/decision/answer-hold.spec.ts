import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueInput } from "../plan/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import {
  holdOf,
  isHoldAnswer,
  liftOf,
  questionOf,
  resumeOf,
} from "./answer-hold.js";
import type { AnswerInput } from "./answer.js";

vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
  signedBody: vi.fn(),
}));

const DECISION = 2300;
const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const T0 = "2026-11-29T09:00:00.000Z";
const SENDER = `sender: the main session (${ANSWER_COMMAND})`;
const HOLD_TEXT =
  "Held: the decision is a one-way wait, so it will not take its default. It stays open, labelled decision:one-way-wait, until the owner replies approve, option <X> or reject.";
const HOLD_MESSAGE =
  "#2300 is a one-way wait: it will not take its default and waits for the owner's reply.";
const HOLD_MESSAGE_ADDED =
  "#2300 gets decision:one-way-wait: it is a one-way wait and will not take its default, and it waits for the owner's reply.";
const PAUSE_LIFTED = " Its pause is lifted: decision:paused is removed.";

const OWNER = "corekraft-owner";

function input(overrides: Partial<AnswerInput> = {}): AnswerInput {
  return {
    issue: DECISION,
    state: "open",
    brief: undefined,
    owner: OWNER,
    comments: [],
    graph: [],
    env: {},
    ...overrides,
  };
}

function labelled(...labels: string[]): IssueInput[] {
  return [
    {
      number: DECISION,
      state: "open",
      labels,
      body: "a brief",
      blockedBy: [],
    },
  ];
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readSender).mockImplementation((body) => {
    const match = /^sender: [^\n(]*\(([^)\n]+)\)/.exec(body);
    return match === null ? undefined : { command: match[1] ?? "" };
  });
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `sender: the main session (${command})\n${body}`,
  }));
});

describe("holdOf makes an open decision a one-way wait with a signed comment that says it will not default", () => {
  it("a hold adds decision:one-way-wait and posts a comment, sender line first, saying it will not take its default", () => {
    expect(holdOf(input(), Date.parse(T1))).toEqual({
      outcome: "labels",
      issue: DECISION,
      comment: `${SENDER}\n${HOLD_TEXT}`,
      add: ["decision:one-way-wait"],
      remove: [],
      message: HOLD_MESSAGE_ADDED,
    });
  });

  it("a hold on a decision that already has the label, with no comment yet, posts the comment and adds nothing", () => {
    expect(
      holdOf(
        input({ graph: labelled("shape:decision", "decision:one-way-wait") }),
        Date.parse(T1),
      ),
    ).toEqual({
      outcome: "labels",
      issue: DECISION,
      comment: `${SENDER}\n${HOLD_TEXT}`,
      add: [],
      remove: [],
      message: HOLD_MESSAGE,
    });
  });
});

describe("holdOf adds nothing a rerun already has on the decision", () => {
  it("a hold already recorded and labelled posts nothing and adds nothing, so a rerun changes nothing", () => {
    const recorded = { body: `${SENDER}\n${HOLD_TEXT}`, at: T2, login: OWNER };

    expect(
      holdOf(
        input({
          comments: [recorded],
          graph: labelled("shape:decision", "decision:one-way-wait"),
        }),
        Date.parse(T1),
      ),
    ).toEqual({
      outcome: "none",
      reason: "#2300 is already a one-way wait, so nothing new is posted.",
    });
    expect(signedBody).not.toHaveBeenCalled();
  });

  it("a hold already recorded but missing its label adds only the label and posts nothing new", () => {
    const recorded = { body: `${SENDER}\n${HOLD_TEXT}`, at: T2, login: OWNER };

    expect(
      holdOf(
        input({ comments: [recorded], graph: labelled("shape:decision") }),
        Date.parse(T1),
      ),
    ).toEqual({
      outcome: "labels",
      issue: DECISION,
      comment: undefined,
      add: ["decision:one-way-wait"],
      remove: [],
      message: HOLD_MESSAGE_ADDED,
    });
    expect(signedBody).not.toHaveBeenCalled();
  });

  it("a hold newer than the recorded hold comment posts a fresh comment, since the owner has held again", () => {
    const older = { body: `${SENDER}\n${HOLD_TEXT}`, at: T0, login: OWNER };

    expect(
      holdOf(
        input({
          comments: [older],
          graph: labelled("shape:decision", "decision:one-way-wait"),
        }),
        Date.parse(T1),
      ),
    ).toMatchObject({ outcome: "labels", comment: `${SENDER}\n${HOLD_TEXT}` });
  });

  it("a hold on a paused decision lifts the pause in the same action, removing decision:paused", () => {
    expect(
      holdOf(
        input({ graph: labelled("shape:decision", "decision:paused") }),
        Date.parse(T1),
      ),
    ).toEqual({
      outcome: "labels",
      issue: DECISION,
      comment: `${SENDER}\n${HOLD_TEXT}`,
      add: ["decision:one-way-wait"],
      remove: ["decision:paused"],
      message: `${HOLD_MESSAGE_ADDED}${PAUSE_LIFTED}`,
    });
  });
});

describe("holdOf refuses a hold the environment cannot sign", () => {
  it("a hold the environment cannot sign refuses with the reason, and labels nothing", () => {
    vi.mocked(signedBody).mockReturnValueOnce({
      error: "Set KORE_ROLE and KORE_AGENT so the comment names its sender.",
    });

    expect(holdOf(input(), Date.parse(T1))).toEqual({
      outcome: "refused",
      reason: "Set KORE_ROLE and KORE_AGENT so the comment names its sender.",
    });
  });
});

describe("questionOf pauses the default until the owner's next non-question reply", () => {
  it("a question adds decision:paused and posts no comment", () => {
    expect(questionOf(input())).toEqual({
      outcome: "labels",
      issue: DECISION,
      comment: undefined,
      add: ["decision:paused"],
      remove: [],
      message:
        "#2300 gets decision:paused: its default waits until the owner's next reply that is not a question.",
    });
    expect(signedBody).not.toHaveBeenCalled();
  });

  it("a question on a decision already paused adds nothing, so a rerun changes nothing", () => {
    expect(
      questionOf(
        input({ graph: labelled("shape:decision", "decision:paused") }),
      ),
    ).toEqual({
      outcome: "none",
      reason: "#2300 is already paused by a question, so nothing changes.",
    });
  });
});

describe("liftOf removes decision:paused when the owner's reply is not a question", () => {
  it("a non-question reply on a paused decision removes decision:paused and adds nothing", () => {
    expect(
      liftOf(
        input({ graph: labelled("shape:decision", "decision:paused") }),
        "the message",
      ),
    ).toEqual({
      outcome: "labels",
      issue: DECISION,
      comment: undefined,
      add: [],
      remove: ["decision:paused"],
      message: "the message",
    });
  });

  it("a non-question reply on a decision that is not paused lifts nothing, so the caller reports it as before", () => {
    expect(
      liftOf(input({ graph: labelled("shape:decision") }), "the message"),
    ).toBeUndefined();
  });
});

describe("resumeOf marks a close that must lift a pause first", () => {
  it("a paused decision's close carries resume, so the pause is lifted before the close", () => {
    expect(
      resumeOf(input({ graph: labelled("shape:decision", "decision:paused") })),
    ).toStrictEqual({ resume: true });
  });

  it("a decision that is not paused carries no resume at all", () => {
    expect(
      resumeOf(input({ graph: labelled("shape:decision") })),
    ).toStrictEqual({});
  });
});

describe("isHoldAnswer recognizes only the hold comment this command signed", () => {
  it("a hold comment signed by decision answer is recognized", () => {
    expect(isHoldAnswer(`${SENDER}\n${HOLD_TEXT}`)).toBe(true);
  });

  it("an unsigned comment that reads as a hold is the owner's, never this command's hold", () => {
    expect(isHoldAnswer(HOLD_TEXT)).toBe(false);
  });

  it("a comment another command signed, or an approve answer, is not a hold answer", () => {
    expect(
      isHoldAnswer(`sender: the main session (decision post)\n${HOLD_TEXT}`),
    ).toBe(false);
    expect(
      isHoldAnswer(
        `${SENDER}\nAnswered: approve, so the decision closes on its recommendation, A.`,
      ),
    ).toBe(false);
  });
});
