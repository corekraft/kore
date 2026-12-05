import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decideAnswer,
  decisionBriefDedupeOn,
  decisionUnreadableVerdictOn,
  parseBrief,
  twoWayOf,
  type AnswerAction,
  type DecisionBrief,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import type { IssueInput } from "../plan/index.js";
import { contextWith } from "./command-support.js";
import { carriedOfPort } from "./decision-carry.js";
import { answerFlagsOf, decideOne } from "./decision-answer-decide.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("./decision-carry.js", () => ({ carriedOfPort: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./poll-helpers.js")>()),
  markerTrustOf: vi.fn(() => Promise.resolve({ value: undefined })),
}));

const REPO = "corekraft/kore";
const SCOPE = { repo: REPO, owner: "corekraft-owner" };
const COMMENTS = [
  {
    body: "the owner's reply",
    createdAt: "2026-11-29T10:00:00Z",
    author: { login: "corekraft-owner" },
  },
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
    await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: true,
      readingOn: true,
    });

    expect(twoWayOf).toHaveBeenCalledWith(
      { issue: 12, body: "a brief", comments: ["the owner's reply"] },
      true,
      undefined,
    );
  });

  it("hands decideAnswer the two-way route twoWayOf gives, so a two-way decision is two-way", async () => {
    vi.mocked(twoWayOf).mockReturnValue(true);

    await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: true,
      readingOn: true,
    });

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({
        issue: 12,
        comments: [
          {
            body: "the owner's reply",
            at: "2026-11-29T10:00:00Z",
            login: "corekraft-owner",
          },
        ],
        twoWay: true,
      }),
    );
  });

  it("hands decideAnswer readingRules on with the readback flag, so the reading rules act", async () => {
    await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: true,
      readingOn: true,
    });

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ readingRules: true }),
    );
  });

  it("hands decideAnswer readingRules off without the readback flag, so a reading does not change main's answer", async () => {
    vi.mocked(twoWayOf).mockReturnValue(true);

    await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: false,
      readingOn: false,
    });

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ readingRules: false }),
    );
  });

  it("returns decideAnswer's action as its value", async () => {
    const result = await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: false,
      readingOn: false,
    });

    expect(result).toEqual({ value: ACTION });
  });
});

describe("decideOne takes the reading rules from decision-free-text-readback, not from the two-way check", () => {
  it("with the two-way check on and the readback flag off, hands decideAnswer a two-way route and readingRules off", async () => {
    vi.mocked(twoWayOf).mockReturnValue(true);

    await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: true,
      readingOn: false,
    });

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ twoWay: true, readingRules: false }),
    );
  });

  it("takes readingRules from the readback flag alone, not from the two-way check", async () => {
    await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: false,
      readingOn: true,
    });

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ readingRules: true }),
    );
  });
});

describe("decideOne decides nothing when the comments cannot be read", () => {
  it("returns the gh read's error, and asks neither twoWayOf nor decideAnswer", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh issue view failed: not found");

    const result = await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: true,
      readingOn: true,
    });

    expect(result).toEqual({ error: "gh issue view failed: not found" });
    expect(twoWayOf).not.toHaveBeenCalled();
    expect(decideAnswer).not.toHaveBeenCalled();
  });
});

describe("decideOne hands decideAnswer what the decision and its comments give", () => {
  it("hands decideAnswer the issue, its state, its brief, its comments, its route, the graph and the spawn environment", async () => {
    vi.mocked(parseBrief).mockReturnValue({ brief: BRIEF });
    vi.mocked(ghJson).mockResolvedValue({
      comments: [
        {
          body: "approve",
          createdAt: "2026-11-30T10:00:00Z",
          author: { login: "corekraft-owner" },
        },
      ],
    });
    const graph = [DECISION];

    await decideOne(context(), SCOPE, graph, DECISION, {
      twoWayOn: false,
      readingOn: false,
    });

    expect(decideAnswer).toHaveBeenCalledWith({
      issue: 12,
      state: "open",
      brief: BRIEF,
      owner: "corekraft-owner",
      comments: [
        {
          body: "approve",
          at: "2026-11-30T10:00:00Z",
          login: "corekraft-owner",
        },
      ],
      twoWay: false,
      readingRules: false,
      graph,
      env: { KORE_ROLE: "lead" },
    });
  });

  it("hands decideAnswer no brief for a decision whose body is no brief, so no reply is acted on", async () => {
    vi.mocked(parseBrief).mockReturnValue({ missing: [] });

    await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: false,
      readingOn: false,
    });

    expect(decideAnswer).toHaveBeenCalledWith(
      expect.objectContaining({ brief: undefined }),
    );
  });
});

describe("decideOne with the charter matcher on", () => {
  it("asks twoWayOf for the route with the charter matcher on", async () => {
    await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: true,
      readingOn: false,
      charterOn: true,
    });

    expect(twoWayOf).toHaveBeenCalledWith(expect.anything(), true, true);
  });
});

describe("decideOne with the unreadable verdict flag", () => {
  it("asks twoWayOf for the route with the unreadable verdict flag on, after the charter flag", async () => {
    await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: true,
      readingOn: false,
      charterOn: false,
      unreadableOn: true,
    });

    expect(twoWayOf).toHaveBeenCalledWith(expect.anything(), true, false, true);
  });

  it("keeps main's call while the unreadable verdict flag is off", async () => {
    await decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: true,
      readingOn: false,
      charterOn: true,
    });

    expect(twoWayOf).toHaveBeenCalledWith(expect.anything(), true, true);
  });
});

describe("decideOne with the ledger's supersession chains", () => {
  const LEDGER = { listOfKind: vi.fn() };
  const carriedOf = vi.fn();
  const decide = () =>
    decideOne(context(), SCOPE, [DECISION], DECISION, {
      twoWayOn: true,
      readingOn: false,
      chains: LEDGER,
    });

  beforeEach(() => {
    carriedOf.mockReset();
    vi.mocked(carriedOfPort).mockReturnValue(carriedOf);
  });

  it("routes on the round carried to the decision", async () => {
    const carried = { from: 9, verdicts: ["v"] };
    carriedOf.mockResolvedValue({ value: carried });

    await decide();

    expect(carriedOf).toHaveBeenCalledWith(12);
    expect(twoWayOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 12, carried }),
      true,
      undefined,
    );
  });

  it("answers nothing when the chain cannot be read", async () => {
    carriedOf.mockResolvedValue({ error: "gh failed" });

    await expect(decide()).resolves.toEqual({ error: "gh failed" });
    expect(decideAnswer).not.toHaveBeenCalled();
  });
});

describe("answerFlagsOf with the unreadable verdict flag", () => {
  const read = () =>
    answerFlagsOf(
      contextWith({ fs: {}, root: () => Promise.resolve("/repo") }),
    );

  it("gives unreadableOn with decision-unreadable-verdict on", async () => {
    vi.mocked(decisionUnreadableVerdictOn).mockResolvedValue(true);

    await expect(read()).resolves.toMatchObject({ unreadableOn: true });
  });

  it("gives no unreadableOn key with the flag off", async () => {
    vi.mocked(decisionUnreadableVerdictOn).mockResolvedValue(false);

    await expect(read()).resolves.not.toHaveProperty("unreadableOn");
  });
});

describe("answerFlagsOf with decision-brief-dedupe", () => {
  const LEDGER = { listOfKind: vi.fn() };
  const read = () =>
    answerFlagsOf(
      contextWith({ fs: {}, root: () => Promise.resolve("/repo") }),
    );

  it("gives the ledger's chains with the flag on", async () => {
    vi.mocked(decisionBriefDedupeOn).mockResolvedValue(true);
    vi.mocked(openLedger).mockResolvedValue({ ledger: LEDGER } as never);

    await expect(read()).resolves.toHaveProperty("chains", LEDGER);
  });

  it("returns the error when the ledger cannot be opened", async () => {
    vi.mocked(decisionBriefDedupeOn).mockResolvedValue(true);
    vi.mocked(openLedger).mockResolvedValue({ error: "no ledger" });

    await expect(read()).resolves.toEqual({ error: "no ledger" });
  });

  it("opens no ledger with the flag off", async () => {
    await expect(read()).resolves.not.toHaveProperty("chains");
    expect(openLedger).not.toHaveBeenCalled();
  });
});
