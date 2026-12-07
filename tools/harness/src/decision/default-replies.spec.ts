import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { repliesSince } from "./default-replies.js";

vi.mock("../ledger/index.js", () => ({ classifyDecisionReply: vi.fn() }));

const POSTED = "2026-12-01T10:00:00.000Z";
const ISSUE = 3754;
const BEFORE = {
  body: "approve",
  at: "2026-12-01T09:00:00.000Z",
  issue: ISSUE,
};
const OPTION = {
  body: "option A",
  at: "2026-12-02T09:00:00.000Z",
  issue: ISSUE,
};
const NOT_A_REPLY = {
  body: "a plain comment",
  at: "2026-12-03T09:00:00.000Z",
  issue: ISSUE,
};

const READ: Record<string, DecisionReply | undefined> = {
  "option A": { kind: "option", option: "A" },
  "approve-all": { kind: "approve-all", at: "2026-12-04T09:00:00.000Z" },
  "a free answer": { kind: "free-text" },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(classifyDecisionReply).mockImplementation((body) => READ[body]);
});

describe("repliesSince names the owner replies posted after the decision", () => {
  it("names an option reply made after the posting, with its option and time", () => {
    expect(
      repliesSince({ postedAt: POSTED, comments: [OPTION, NOT_A_REPLY] }),
    ).toStrictEqual([
      "the owner replied on #3754 at 2026-12-02T09:00:00.000Z: option A",
    ]);
  });

  it("reads no comment made before the posting, so an earlier reply never counts", () => {
    expect(
      repliesSince({ postedAt: POSTED, comments: [BEFORE] }),
    ).toStrictEqual([]);
    expect(classifyDecisionReply).not.toHaveBeenCalled();
  });

  it("names nothing for a comment that is not a reply", () => {
    expect(
      repliesSince({ postedAt: POSTED, comments: [NOT_A_REPLY] }),
    ).toStrictEqual([]);
  });

  it("names approve all and free text by their words", () => {
    const approve = {
      ...OPTION,
      body: "approve-all",
      at: "2026-12-04T09:00:00.000Z",
    };
    const free = {
      ...OPTION,
      body: "a free answer",
      at: "2026-12-05T09:00:00.000Z",
    };
    expect(
      repliesSince({ postedAt: POSTED, comments: [approve, free] }),
    ).toStrictEqual([
      "the owner replied on #3754 at 2026-12-04T09:00:00.000Z: approve all",
      "the owner replied on #3754 at 2026-12-05T09:00:00.000Z: free text",
    ]);
  });
});

describe("repliesSince reads every kind of owner reply as broken silence", () => {
  it.each<[string, DecisionReply]>([
    ["approve", { kind: "approve" }],
    ["reject", { kind: "reject" }],
    ["hold", { kind: "hold" }],
    ["question", { kind: "question" }],
    ["option 1, ceiling $5", { kind: "option", option: "1", ceiling: "$5" }],
  ])("names the reply as %s", (name, reply) => {
    vi.mocked(classifyDecisionReply).mockReturnValue(reply);

    expect(
      repliesSince({ postedAt: POSTED, comments: [OPTION] }),
    ).toStrictEqual([
      `the owner replied on #3754 at 2026-12-02T09:00:00.000Z: ${name}`,
    ]);
  });

  it("reads each comment with its own body, issue and time, as the classifier takes them", () => {
    repliesSince({
      postedAt: POSTED,
      comments: [{ ...OPTION, body: "approve all", issue: 1923 }],
    });

    expect(classifyDecisionReply).toHaveBeenCalledWith(
      "approve all",
      1923,
      OPTION.at,
    );
  });
});
