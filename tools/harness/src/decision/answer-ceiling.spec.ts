import { beforeEach, describe, expect, it, vi } from "vitest";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import { readSender, signedBody } from "../sender/index.js";
import { decideAnswer, type AnswerInput } from "./answer.js";
import { resumeOf } from "./answer-hold.js";
import { latestReply, optionNameOf, optionNamed } from "./answer-reading.js";

vi.mock("./option-name.js");
vi.mock("./answer-reading.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./answer-reading.js")>()),
  labelOf: vi.fn(),
  latestReply: vi.fn(),
  optionNameOf: vi.fn(),
  optionNamed: vi.fn(),
  namedOptionOf: vi.fn(),
  readingOf: vi.fn(),
  recordAgreesWith: vi.fn(),
  spawnOf: vi.fn(),
}));
vi.mock("./answer-researcher.js");
vi.mock("./answer-reject.js", () => ({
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

const OPTION = "B: the local disk";

const input: AnswerInput = {
  issue: 2300,
  state: "open",
  brief: {
    question: "Which store?",
    category: "product-scope",
    options: ["A: the object store", OPTION],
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
  },
  owner: "corekraft-owner",
  comments: [],
  graph: [],
  env: {},
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(optionNamed).mockReturnValue(OPTION);
  vi.mocked(optionNameOf).mockReturnValue("B");
  vi.mocked(signedBody).mockImplementation((_env, _command, body) => ({
    body,
  }));
  vi.mocked(readSender).mockReturnValue(undefined);
  vi.mocked(unblockInputOf).mockReturnValue({ edges: [], open: new Set() });
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set<number>(),
    ready: new Set<number>(),
  });
  vi.mocked(resumeOf).mockReturnValue({});
});

describe("the record of an option answer keeps the owner's spending ceiling", () => {
  it("names the amount, as the owner wrote it, beside the option", () => {
    vi.mocked(latestReply).mockReturnValue({
      reply: { kind: "option", option: "B", ceiling: "$5.00" },
      at: 0,
    });

    expect(decideAnswer(input)).toMatchObject({
      outcome: "close",
      comment:
        "Answered: option B, ceiling $5.00, so the decision closes on B: the local disk.\nUnblocks no open issue.\nDirectly ready: none.",
    });
  });
});
