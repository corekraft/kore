import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decideAnswer,
  parseBrief,
  twoWayOf,
  type AnswerAction,
  type DecisionBrief,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import type { IssueInput } from "../plan/index.js";
import { contextWith } from "./command-support.js";
import { decideOne } from "./decision-answer-decide.js";

// decideOne is the unit: the gh comment read, the brief parser, the two-way route and the decision are mocked,
// so each test asserts what decideOne reads and hands them, and what it returns for each.

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");

const REPO = "corekraft/kore";
const COMMENTS = [
  { body: "the owner's reply", createdAt: "2026-11-29T10:00:00Z" },
];
const DECISION: IssueInput = {
  number: 12,
  state: "open",
  labels: ["shape:decision"],
  body: "a brief",
  blockedBy: [],
};
const ACTION: AnswerAction = { outcome: "none", reason: "no owner reply" };
const BRIEF: DecisionBrief = {
  question: "Which store does the ledger use?",
  category: "product-scope",
  options: ["A: Postgres", "B: SQLite"],
  evidence: ["#2200"],
  recommendation: "A: Postgres",
  tests: {
    flagOrNoChange: true,
    revertable: true,
    noExternalEffect: true,
    destroysNothing: true,
  },
  reversibility: "a migration can move back to SQLite",
  unblocks: [13],
  default: { kind: "none" },
};

function context() {
  const runner = { run: vi.fn() };
  return contextWith({ runner, env: { KORE_ROLE: "lead" } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseBrief).mockReturnValue({ missing: [] });
  vi.mocked(twoWayOf).mockReturnValue(false);
  vi.mocked(decideAnswer).mockReturnValue(ACTION);
  vi.mocked(ghJson).mockResolvedValue({ comments: COMMENTS });
});

describe("decideOne reads the route the decision's body and comments give, with the flag", () => {
  it("asks twoWayOf for the route from the decision's body and its comment bodies, with the flag on", async () => {
    await decideOne(context(), REPO, [DECISION], DECISION, true);

    expect(twoWayOf).toHaveBeenCalledWith(
      { issue: 12, body: "a brief", comments: ["the owner's reply"] },
      true,
    );
  });

  it("hands decideAnswer the two-way route twoWayOf gives, so a two-way decision is two-way", async () => {
    vi.mocked(twoWayOf).mockReturnValue(true);

    await decideOne(context(), REPO, [DECISION], DECISION, true);

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({
        issue: 12,
        comments: [{ body: "the owner's reply", at: "2026-11-29T10:00:00Z" }],
        twoWay: true,
      }),
    );
  });

  it("hands decideAnswer readingRules on with the flag, so the reading rules act", async () => {
    await decideOne(context(), REPO, [DECISION], DECISION, true);

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ readingRules: true }),
    );
  });

  it("hands decideAnswer readingRules off without the flag, so a reading does not change main's answer", async () => {
    vi.mocked(twoWayOf).mockReturnValue(true);

    await decideOne(context(), REPO, [DECISION], DECISION, false);

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ readingRules: false }),
    );
  });

  it("returns decideAnswer's action as its value", async () => {
    const result = await decideOne(
      context(),
      REPO,
      [DECISION],
      DECISION,
      false,
    );

    expect(result).toEqual({ value: ACTION });
  });
});

describe("decideOne decides nothing when the comments cannot be read", () => {
  it("returns the gh read's error, and asks neither twoWayOf nor decideAnswer", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh issue view failed: not found");

    const result = await decideOne(context(), REPO, [DECISION], DECISION, true);

    expect(result).toEqual({ error: "gh issue view failed: not found" });
    expect(twoWayOf).not.toHaveBeenCalled();
    expect(decideAnswer).not.toHaveBeenCalled();
  });
});

describe("decideOne hands decideAnswer what the decision and its comments give", () => {
  it("hands decideAnswer the issue, its state, its brief, its comments, its route, the graph and the spawn environment", async () => {
    vi.mocked(parseBrief).mockReturnValue({ brief: BRIEF });
    vi.mocked(ghJson).mockResolvedValue({
      comments: [{ body: "approve", createdAt: "2026-11-30T10:00:00Z" }],
    });
    const graph = [DECISION];

    await decideOne(context(), REPO, graph, DECISION, false);

    expect(decideAnswer).toHaveBeenCalledWith({
      issue: 12,
      state: "open",
      brief: BRIEF,
      comments: [{ body: "approve", at: "2026-11-30T10:00:00Z" }],
      twoWay: false,
      readingRules: false,
      graph,
      env: { KORE_ROLE: "lead" },
    });
  });

  it("hands decideAnswer no brief for a decision whose body is no brief, so no reply is acted on", async () => {
    vi.mocked(parseBrief).mockReturnValue({ missing: [] });

    await decideOne(context(), REPO, [DECISION], DECISION, false);

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ brief: undefined }),
    );
  });
});
