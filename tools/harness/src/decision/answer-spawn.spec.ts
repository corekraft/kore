import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import {
  decideAnswer,
  type AnswerComment,
  type AnswerInput,
} from "./answer.js";
import { labelOf, readingOf, spawnOf } from "./answer-reading.js";
import { liftOf, resumeOf } from "./answer-hold.js";
import type { DecisionBrief } from "./brief.js";

// decideAnswer's spawn branch (#2259, slice 3): a free-text reply with the reading rules on and no reading after it
// starts one researcher, through spawnOf, and a reply with a reading after it starts none. On a paused decision the
// spawn carries the pause's lift. With decision-two-way-check off the reply is not handled yet, as on main. Every
// sibling is mocked: spawnOf builds the spawn and is asserted on here, and its shape is answer-reading-spawn.spec.ts's.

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
// REPLY_LABELS stays real: the not-handled message names the reply class with it.
vi.mock("./answer-reading.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./answer-reading.js")>()),
  labelOf: vi.fn(),
  namedOptionOf: vi.fn(),
  optionNameOf: vi.fn(),
  optionNamed: vi.fn(),
  readingOf: vi.fn(),
  spawnOf: vi.fn(),
}));
vi.mock("./answer-hold.js", () => ({
  holdOf: vi.fn(),
  liftOf: vi.fn(),
  questionOf: vi.fn(),
  resumeOf: vi.fn(),
}));
vi.mock("./answer-reject.js", () => ({
  applyReject: vi.fn(),
  isRejectAnswer: vi.fn(),
  rejectOf: vi.fn(),
}));

const DECISION = 2300;
const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const FREE = "maybe, check the flag";
const NO_SPAWN_REASON =
  "#2300 is one-way, so its reading waits for an untagged approve that follows it";
const NOT_HANDLED =
  "Not handled yet: the owner's free-text reply on #2300 closes nothing; only approve and option <X> close a decision.";
const SPAWN = {
  outcome: "spawn" as const,
  issue: DECISION,
  name: "reading-2300-1795946400",
  brief: "the brief text the researcher is given",
  reason:
    "one researcher reads the owner's reply on #2300 back; nothing closes until its reading is posted",
};

const BRIEF: DecisionBrief = {
  question: "Which store holds the backups?",
  category: "product-scope",
  options: ["A: the object store, costs more", "B: the local disk, costs less"],
  evidence: ["#2222"],
  recommendation: "A: the object store, costs more",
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
  [FREE]: { kind: "free-text" },
};

function owner(body: string, at: string): AnswerComment {
  return { body, at };
}

function input(overrides: Partial<AnswerInput> = {}): AnswerInput {
  return {
    issue: DECISION,
    state: "open",
    brief: BRIEF,
    comments: [owner(FREE, T1)],
    graph: [],
    env: {},
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(labelOf).mockImplementation((option) => option.split(":")[0] ?? "");
  vi.mocked(readSender).mockReturnValue(undefined);
  vi.mocked(classifyDecisionReply).mockImplementation(
    (body) => REPLIES[body.trim()],
  );
  vi.mocked(readingOf).mockReturnValue(undefined);
  vi.mocked(spawnOf).mockReturnValue(SPAWN);
  vi.mocked(unblockInputOf).mockReturnValue({ edges: [], open: new Set() });
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set(),
    ready: new Set(),
  });
  vi.mocked(liftOf).mockReturnValue(undefined);
  vi.mocked(signedBody).mockReturnValue({ body: "signed" });
});

describe("decideAnswer starts one researcher for a free-text reply when the reading rules are on", () => {
  it("returns the spawn that spawnOf builds for the reply, at the reply's time, with the brief", () => {
    const action = decideAnswer(input({ readingRules: true }));

    expect(action).toEqual(SPAWN);
    expect(spawnOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: DECISION, comments: [owner(FREE, T1)] }),
      Date.parse(T1),
      BRIEF,
    );
  });

  it("spawns for a two-way decision too: its reading is still needed before anything closes", () => {
    const action = decideAnswer(input({ readingRules: true, twoWay: true }));

    expect(action.outcome).toBe("spawn");
  });

  it("on a paused decision the spawn carries the pause's lift, since the reply is not a question", () => {
    vi.mocked(resumeOf).mockReturnValue({ resume: true });

    const action = decideAnswer(input({ readingRules: true }));

    expect(action).toEqual({ ...SPAWN, resume: true });
  });
});

describe("decideAnswer spawns no researcher once a reading follows the reply", () => {
  it("a rerun whose reply already has its reading after it spawns nothing and waits for the owner", () => {
    vi.mocked(readingOf).mockReturnValue({
      body: "read as option B",
      at: Date.parse(T2),
    });

    const action = decideAnswer(
      input({
        readingRules: true,
        comments: [owner(FREE, T1), owner("read as option B", T2)],
      }),
    );

    expect(action).toEqual({ outcome: "none", reason: NO_SPAWN_REASON });
    expect(spawnOf).not.toHaveBeenCalled();
  });
});

describe("decideAnswer with decision-two-way-check off is main's answer: nothing spawns", () => {
  it("a free-text reply is not handled yet, and no researcher is spawned", () => {
    const action = decideAnswer(input({ readingRules: false }));

    expect(action).toEqual({
      outcome: "not-handled",
      issue: DECISION,
      message: NOT_HANDLED,
    });
    expect(spawnOf).not.toHaveBeenCalled();
  });

  it("an unset rules flag reads as off, so a free-text reply spawns nothing", () => {
    const action = decideAnswer(input());

    expect(action).toEqual({
      outcome: "not-handled",
      issue: DECISION,
      message: NOT_HANDLED,
    });
    expect(spawnOf).not.toHaveBeenCalled();
  });
});
