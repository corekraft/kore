import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSender, type Sender } from "../sender/index.js";
import { OWNER_ITEMS_ISSUE, classifyDecisionReply } from "./decision-reply.js";

vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  readSender: vi.fn(),
}));

const AT = "2026-11-29T09:00:00Z";
const DECISION = 2243;

const writerSender: Sender = {
  command: "review post",
  session: { role: "writer", name: "fix-x" },
};

const mainSender: Sender = { command: "decision inbox" };

beforeEach(() => {
  vi.mocked(readSender).mockReturnValue(undefined);
});

describe("classifyDecisionReply: keywords on a decision issue", () => {
  it("reads approve, reject and hold as their own keyword, whatever the case", () => {
    expect(classifyDecisionReply("approve", DECISION, AT)).toEqual({
      kind: "approve",
    });
    expect(classifyDecisionReply("APPROVE", DECISION, AT)).toEqual({
      kind: "approve",
    });
    expect(classifyDecisionReply("Reject", DECISION, AT)).toEqual({
      kind: "reject",
    });
    expect(classifyDecisionReply("hold", DECISION, AT)).toEqual({
      kind: "hold",
    });
  });

  it("ignores surrounding whitespace and one trailing full stop or bang", () => {
    expect(classifyDecisionReply("  approve \n", DECISION, AT)).toEqual({
      kind: "approve",
    });
    expect(classifyDecisionReply("approve.", DECISION, AT)).toEqual({
      kind: "approve",
    });
    expect(classifyDecisionReply("Hold!", DECISION, AT)).toEqual({
      kind: "hold",
    });
  });

  it("captures the option letter from option <X>, as the owner wrote it", () => {
    expect(classifyDecisionReply("option B", DECISION, AT)).toEqual({
      kind: "option",
      option: "B",
    });
    expect(classifyDecisionReply("OPTION b.", DECISION, AT)).toEqual({
      kind: "option",
      option: "b",
    });
  });

  it("reads option with no letter, or with more than one word after it, as free text", () => {
    expect(classifyDecisionReply("option", DECISION, AT)).toEqual({
      kind: "free-text",
    });
    expect(classifyDecisionReply("option B C", DECISION, AT)).toEqual({
      kind: "free-text",
    });
  });

  it("treats a keyword inside a longer reply as free text, not as the keyword", () => {
    expect(
      classifyDecisionReply("approve, but check the flag", DECISION, AT),
    ).toEqual({ kind: "free-text" });
    expect(
      classifyDecisionReply("I would not reject this", DECISION, AT),
    ).toEqual({ kind: "free-text" });
  });
});

describe("classifyDecisionReply: an option with a spending ceiling", () => {
  it("reads option X, ceiling $N as that option with the amount as written", () => {
    expect(
      classifyDecisionReply("option 1, ceiling $5", DECISION, AT),
    ).toStrictEqual({ kind: "option", option: "1", ceiling: "$5" });
    expect(
      classifyDecisionReply("Option B, Ceiling $12.50.", DECISION, AT),
    ).toStrictEqual({ kind: "option", option: "B", ceiling: "$12.50" });
  });

  it("gives an option alone no ceiling", () => {
    expect(classifyDecisionReply("option 1", DECISION, AT)).toStrictEqual({
      kind: "option",
      option: "1",
    });
  });

  it.each([
    "option 1, ceiling $5.5",
    "option 1, ceiling 5",
    "option 1, ceiling $1,000",
    "option 1, ceiling $5 a month",
    "option 1 ceiling $5",
    "option 1, budget $5",
    "option 1, ceiling $5 or $10",
    "option 1, 2, ceiling $5",
    "option 1, ceiling $5, but not yet",
  ])("reads %s as free text", (text) => {
    expect(classifyDecisionReply(text, DECISION, AT)).toStrictEqual({
      kind: "free-text",
    });
  });
});

describe("classifyDecisionReply: questions, free text and approve all", () => {
  it("reads text ending in a question mark as a question, even when it names a keyword", () => {
    expect(
      classifyDecisionReply("Which option is cheaper?", DECISION, AT),
    ).toEqual({ kind: "question" });
    expect(classifyDecisionReply("approve?", DECISION, AT)).toEqual({
      kind: "question",
    });
  });

  it("reads any other untagged text as free text, to be read back by the researcher", () => {
    expect(
      classifyDecisionReply(
        "Go with the cheaper one, then ship it",
        DECISION,
        AT,
      ),
    ).toEqual({ kind: "free-text" });
  });

  it("reads approve all on the owner-items issue as its own kind, carrying the comment's time", () => {
    expect(OWNER_ITEMS_ISSUE).toBe(1923);
    expect(classifyDecisionReply("approve all", OWNER_ITEMS_ISSUE, AT)).toEqual(
      { kind: "approve-all", at: AT },
    );
    expect(classifyDecisionReply("APPROVE ALL", OWNER_ITEMS_ISSUE, AT)).toEqual(
      { kind: "approve-all", at: AT },
    );
  });

  it("reads approve all on any other issue as free text", () => {
    expect(classifyDecisionReply("approve all", DECISION, AT)).toEqual({
      kind: "free-text",
    });
  });
});

describe("classifyDecisionReply: what is never an answer", () => {
  it("yields nothing for an empty reply, which a reaction is, since it carries no text", () => {
    expect(classifyDecisionReply("", DECISION, AT)).toBeUndefined();
    expect(classifyDecisionReply("  \n", DECISION, AT)).toBeUndefined();
  });

  it("yields nothing for a comment with a sender line, even when its text is approval syntax", () => {
    vi.mocked(readSender).mockReturnValue(writerSender);
    expect(
      classifyDecisionReply(
        "sender: writer fix-x (review post)\napprove",
        DECISION,
        AT,
      ),
    ).toBeUndefined();
    vi.mocked(readSender).mockReturnValue(mainSender);
    expect(
      classifyDecisionReply(
        "sender: the main session (decision inbox)\napprove all",
        OWNER_ITEMS_ISSUE,
        AT,
      ),
    ).toBeUndefined();
  });

  it("yields nothing for a comment that starts with an hc tag, even when no sender line is read", () => {
    vi.mocked(readSender).mockReturnValue(undefined);
    expect(
      classifyDecisionReply(
        '<hc from="w3:p1 issue-2243">\nreject',
        DECISION,
        AT,
      ),
    ).toBeUndefined();
  });

  it("yields nothing for a tagged question, which is not an answer either", () => {
    vi.mocked(readSender).mockReturnValue(writerSender);
    expect(
      classifyDecisionReply(
        "sender: writer fix-x (review post)\nwhy?",
        DECISION,
        AT,
      ),
    ).toBeUndefined();
  });
});
