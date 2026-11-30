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
import { isRejectAnswer } from "./answer-reject.js";
import { resumeOf } from "./answer-hold.js";
import {
  labelOf,
  namedOptionOf,
  optionNameOf,
  optionNamed,
  readingOf,
} from "./answer-reading.js";
import type { DecisionBrief } from "./brief.js";

// The option readers reach this spec through answer-reading.ts's re-export of option-name.ts, which option-name.spec.ts tests.
vi.mock("./option-name.js");
vi.mock("../ledger/index.js", () => ({
  classifyDecisionReply: vi.fn(),
}));
// REPLY_LABELS stays real: the reply labels name the other replies. The option reader, the label reader and the
// reading are mocked: option matching is tested in option-name.spec.ts, so these tests check what decideAnswer does
// with the names it finds.
vi.mock("./answer-reading.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./answer-reading.js")>()),
  labelOf: vi.fn(),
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
const SENDER = `sender: the main session (${ANSWER_COMMAND})`;
const UNBLOCK_INPUT = { edges: [], open: new Set<number>() };

// The option lines of #2763 and #2770 as their briefs write them: bold labels with a letter, and bullets with no bold.
const OPTIONS_2763 = [
  "**(a) Nothing in the repository; rely on identities (ADR 0091).** Pane writes are bounded by GitHub App token scopes and rulesets.",
  "**(b) Role definition only.** Keep `tools: Read, Grep, Glob, Bash` in `.claude/agents/<role>.md`.",
  "**(c) Enforced read-only environment for read-only panes.** Run reader-type panes under an OS sandbox.",
  "**(d) Terminal-level permissions in hc.** Not assessed.",
  "**(e) Narrow no-merge refusal for read-only roles that hold a PR-write token**, by extending `role-no-merge` to them.",
];
const OPTIONS_2770 = [
  "(e) Accept section 10 as written.",
  "(a) A new rule id, for example `role-guard-file`, with its own row.",
  "(b) A new id in audit, then requested, approved and activated.",
  "(c) Keep the id `role-read-only` for the guard-file refusal only.",
  "(d) A deny rule in `.claude/settings.json`.",
];

const BRIEF: DecisionBrief = {
  question: "Which option does the owner take?",
  category: "product-scope",
  options: OPTIONS_2763,
  evidence: ["#2222"],
  recommendation: "(a)",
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

const REPLIES: Record<string, DecisionReply> = {
  approve: { kind: "approve" },
  "option a": { kind: "option", option: "a" },
  "option b": { kind: "option", option: "b" },
  "option e": { kind: "option", option: "e" },
  "option z": { kind: "option", option: "z" },
};

/** The letters of a brief's options, by position: the names a refusal lists. */
const LETTERS = ["a", "b", "c", "d", "e"];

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

beforeEach(() => {
  vi.resetAllMocks();
  // The label reader returns each option's whole text. Without an implementation labelOf returns undefined, and the
  // spec would fail on a TypeError instead of on the refusal the merge base gives for the same reply.
  vi.mocked(labelOf).mockImplementation((option) => option);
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
  vi.mocked(unblockInputOf).mockReturnValue(UNBLOCK_INPUT);
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set<number>(),
    ready: new Set<number>(),
  });
  vi.mocked(resumeOf).mockReturnValue({});
});

describe("decideAnswer asks the option reader for the option a reply names (#2846)", () => {
  it("option b asks for the brief's options named b, and closes on the option it finds, named by its letter", () => {
    vi.mocked(optionNamed).mockReturnValue(OPTIONS_2763[1]);
    vi.mocked(optionNameOf).mockReturnValue("b");

    const action = decideAnswer(
      input({
        brief: { ...BRIEF, options: OPTIONS_2763 },
        comments: [owner("option b", T1)],
      }),
    );

    expect(optionNamed).toHaveBeenCalledWith(OPTIONS_2763, "b", labelOf);
    expect(action).toMatchObject({
      outcome: "close",
      comment: `${SENDER}\nAnswered: option b, so the decision closes on ${OPTIONS_2763[1]}.\nUnblocks no open issue.\nDirectly ready: none.`,
    });
  });

  it("option e closes on the option the reader finds for e in #2770's bullets", () => {
    vi.mocked(optionNamed).mockReturnValue(OPTIONS_2770[0]);
    vi.mocked(optionNameOf).mockReturnValue("e");

    const action = decideAnswer(
      input({
        brief: { ...BRIEF, options: OPTIONS_2770 },
        comments: [owner("option e", T1)],
      }),
    );

    expect(action).toMatchObject({
      outcome: "close",
      comment: `${SENDER}\nAnswered: option e, so the decision closes on ${OPTIONS_2770[0]}.\nUnblocks no open issue.\nDirectly ready: none.`,
    });
  });

  it("an option the reader does not find is refused, and the refusal lists the options by letter", () => {
    vi.mocked(optionNamed).mockReturnValue(undefined);
    vi.mocked(optionNameOf).mockImplementation(
      (option) => LETTERS[OPTIONS_2763.indexOf(option)] ?? option,
    );

    const action = decideAnswer(input({ comments: [owner("option z", T1)] }));

    expect(action).toEqual({
      outcome: "refused",
      reason:
        "The reply names option z, which is not one of #2300's options (a, b, c, d, e): reply with one of them.",
    });
  });
});

describe("decideAnswer matches a reading's option with the same reader (#2846)", () => {
  it("a reading that reads option b closes an approved decision on the option the reader finds, named by its letter", () => {
    vi.mocked(readingOf).mockReturnValue({
      body: "read as option b",
      at: Date.parse(T2),
    });
    vi.mocked(namedOptionOf).mockReturnValue("b");
    vi.mocked(optionNamed).mockReturnValue(OPTIONS_2763[1]);
    vi.mocked(optionNameOf).mockReturnValue("b");

    const action = decideAnswer(input({ readingRules: true, twoWay: true }));

    expect(optionNamed).toHaveBeenCalledWith(OPTIONS_2763, "b", labelOf);
    expect(action).toMatchObject({
      outcome: "close",
      comment: `${SENDER}\nAnswered: the reading on #2300 reads option b, so the decision closes on ${OPTIONS_2763[1]}.\nUnblocks no open issue.\nDirectly ready: none.`,
    });
  });

  it("a reading that reads an option letter the brief does not have is refused, listing the options by letter", () => {
    vi.mocked(readingOf).mockReturnValue({
      body: "read as option z",
      at: Date.parse(T2),
    });
    vi.mocked(namedOptionOf).mockReturnValue("z");
    vi.mocked(optionNamed).mockReturnValue(undefined);
    vi.mocked(optionNameOf).mockImplementation(
      (option) => LETTERS[OPTIONS_2763.indexOf(option)] ?? option,
    );

    const action = decideAnswer(input({ readingRules: true, twoWay: true }));

    expect(action).toEqual({
      outcome: "refused",
      reason:
        "The reading on #2300 reads option z, which is not one of #2300's options (a, b, c, d, e): post a reading that reads one of them, then rerun.",
    });
  });
});
