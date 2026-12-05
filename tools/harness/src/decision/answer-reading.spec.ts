import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { readSender } from "../sender/index.js";
import {
  labelOf,
  namedOptionOf,
  readingOf,
  recordAgreesWith,
  type LatestReply,
  type TimedComment,
} from "./answer-reading.js";
import { authoredByOwner } from "./owner-reply.js";
import { READING_COMMAND } from "./post.js";

vi.mock("./option-name.js");
vi.mock("../ledger/index.js", () => ({
  classifyDecisionReply: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
}));
vi.mock("./post.js", () => ({
  READING_COMMAND: "decision post reading",
}));
vi.mock("./owner-reply.js", () => ({
  authoredByOwner: vi.fn(),
}));

const ISSUE = 2300;
const OWNER = "corekraft-owner";
const OTHER = "another-account";
const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const T3 = "2026-11-29T12:00:00.000Z";
const T0 = "2026-11-29T09:00:00.000Z";
const FREE = "maybe, check the flag first";
const APPROVE = "approve";
const READING = "the reading: read as option B, the local disk";
const OTHER_READING = "the reading: read as option A, Postgres";
const TAGGED_FREE = `sender: the main session (decision answer)\n${FREE}`;
const DECISION_ANSWER_TAGGED =
  "sender: the main session (decision answer)\nClosed.";
const READING_TAGGED = `sender: the main session (${READING_COMMAND})\n${READING}`;
const OTHER_READING_TAGGED = `sender: the main session (${READING_COMMAND})\n${OTHER_READING}`;

const REPLIES: Record<string, DecisionReply> = {
  [FREE]: { kind: "free-text" },
  [APPROVE]: { kind: "approve" },
  [TAGGED_FREE]: { kind: "free-text" },
};

const FREE_LATEST: LatestReply = {
  reply: { kind: "free-text" },
  at: Date.parse(T1),
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(classifyDecisionReply).mockImplementation(
    (body) => REPLIES[body.trim()],
  );
  vi.mocked(readSender).mockImplementation((body) => {
    const match = /^sender: [^\n(]*\(([^)\n]+)\)/.exec(body);
    return match === null ? undefined : { command: match[1] ?? "" };
  });
  vi.mocked(authoredByOwner).mockImplementation(
    (login, owner) => login === owner,
  );
});

describe("readingOf returns the reading a session posted after the owner's latest free-text reply", () => {
  it("returns the reading posted after the owner's free-text reply, with its time", () => {
    const comments: TimedComment[] = [
      { body: FREE, at: T1, login: OWNER },
      { body: READING_TAGGED, at: T2, login: OWNER },
    ];

    expect(readingOf(ISSUE, comments, FREE_LATEST, OWNER)).toEqual({
      body: READING_TAGGED,
      at: Date.parse(T2),
    });
  });

  it("returns the newest of several readings posted after the owner's free-text reply", () => {
    const comments: TimedComment[] = [
      { body: FREE, at: T1, login: OWNER },
      { body: READING_TAGGED, at: T2, login: OWNER },
      { body: OTHER_READING_TAGGED, at: T3, login: OWNER },
    ];

    expect(readingOf(ISSUE, comments, FREE_LATEST, OWNER)).toEqual({
      body: OTHER_READING_TAGGED,
      at: Date.parse(T3),
    });
  });

  it("returns nothing for a reading posted before the owner's free-text reply, so an old reading never counts", () => {
    const comments: TimedComment[] = [
      { body: READING_TAGGED, at: T0, login: OWNER },
      { body: FREE, at: T1, login: OWNER },
    ];

    expect(readingOf(ISSUE, comments, FREE_LATEST, OWNER)).toBeUndefined();
  });

  it("returns nothing when the issue has no owner free-text reply, so a reading alone is never acted on", () => {
    const comments: TimedComment[] = [
      { body: READING_TAGGED, at: T2, login: OWNER },
    ];

    expect(readingOf(ISSUE, comments, FREE_LATEST, OWNER)).toBeUndefined();
  });

  it("returns nothing when the free-text reply was written by another login", () => {
    const comments: TimedComment[] = [
      { body: FREE, at: T1, login: OTHER },
      { body: READING_TAGGED, at: T2, login: OWNER },
    ];

    expect(readingOf(ISSUE, comments, FREE_LATEST, OWNER)).toBeUndefined();
  });

  it("ignores a comment that is not from the reading command, even when it comes after the free-text reply", () => {
    const comments: TimedComment[] = [
      { body: FREE, at: T1, login: OWNER },
      { body: DECISION_ANSWER_TAGGED, at: T2, login: OWNER },
    ];

    expect(readingOf(ISSUE, comments, FREE_LATEST, OWNER)).toBeUndefined();
  });

  it("never counts a tagged comment as the owner's free-text reply, so a tagged free-text line gives no reading", () => {
    const comments: TimedComment[] = [
      { body: TAGGED_FREE, at: T1, login: OWNER },
      { body: READING_TAGGED, at: T2, login: OWNER },
    ];

    expect(readingOf(ISSUE, comments, FREE_LATEST, OWNER)).toBeUndefined();
  });
});

describe("readingOf weighs the owner's latest approve against the reading", () => {
  it("returns a reading that comes before the owner's approve, since that approve acts on the reading", () => {
    const comments: TimedComment[] = [
      { body: FREE, at: T1, login: OWNER },
      { body: READING_TAGGED, at: T2, login: OWNER },
      { body: APPROVE, at: T3, login: OWNER },
    ];
    const approveLatest: LatestReply = {
      reply: { kind: "approve" },
      at: Date.parse(T3),
    };

    expect(readingOf(ISSUE, comments, approveLatest, OWNER)).toEqual({
      body: READING_TAGGED,
      at: Date.parse(T2),
    });
  });

  it("returns nothing for a reading posted after the owner's approve, since that approve answered the question first", () => {
    const comments: TimedComment[] = [
      { body: FREE, at: T1, login: OWNER },
      { body: APPROVE, at: T2, login: OWNER },
      { body: READING_TAGGED, at: T3, login: OWNER },
    ];
    const approveLatest: LatestReply = {
      reply: { kind: "approve" },
      at: Date.parse(T2),
    };

    expect(readingOf(ISSUE, comments, approveLatest, OWNER)).toBeUndefined();
  });
});

describe("recordAgreesWith replays a recorded answer only as the owner's latest reply decides", () => {
  const APPROVE_LATEST: LatestReply = {
    reply: { kind: "approve" },
    at: Date.parse(T1),
  };
  const REJECT_LATEST: LatestReply = {
    reply: { kind: "reject" },
    at: Date.parse(T1),
  };
  const HOLD_LATEST: LatestReply = {
    reply: { kind: "hold" },
    at: Date.parse(T1),
  };
  const ANSWERED = { rejected: false };
  const REJECTED = { rejected: true };

  it("a recorded rejection agrees only with an owner reject", () => {
    const input = { issue: ISSUE, owner: OWNER, comments: [] };

    expect(recordAgreesWith(input, REJECTED, REJECT_LATEST)).toBe(true);
    expect(recordAgreesWith(input, REJECTED, APPROVE_LATEST)).toBe(false);
  });

  it("a recorded answer agrees with an owner approve or option, never with a hold", () => {
    const input = { issue: ISSUE, owner: OWNER, comments: [] };

    expect(recordAgreesWith(input, ANSWERED, APPROVE_LATEST)).toBe(true);
    expect(
      recordAgreesWith(input, ANSWERED, {
        reply: { kind: "option", option: "B" },
        at: Date.parse(T1),
      }),
    ).toBe(true);
    expect(recordAgreesWith(input, ANSWERED, HOLD_LATEST)).toBe(false);
  });

  it("a recorded answer after a free-text reply agrees only once the owner's reading is there", () => {
    const freeOnly = [{ body: FREE, at: T1, login: OWNER }];
    const withReading = [
      ...freeOnly,
      { body: READING_TAGGED, at: T2, login: OWNER },
    ];

    expect(
      recordAgreesWith(
        { issue: ISSUE, owner: OWNER, comments: freeOnly },
        ANSWERED,
        FREE_LATEST,
      ),
    ).toBe(false);
    const reading = {
      issue: ISSUE,
      owner: OWNER,
      comments: withReading,
      readingRules: true,
      twoWay: true,
    };
    expect(recordAgreesWith(reading, ANSWERED, FREE_LATEST)).toBe(true);
    expect(
      recordAgreesWith(
        { ...reading, readingRules: false },
        ANSWERED,
        FREE_LATEST,
      ),
    ).toBe(false);
    expect(
      recordAgreesWith({ ...reading, twoWay: false }, ANSWERED, FREE_LATEST),
    ).toBe(false);
  });
});

describe("namedOptionOf reads the option letter a reading names with read as option <X>", () => {
  it("returns the letter after read as option", () => {
    expect(namedOptionOf(READING)).toBe("B");
  });

  it("stops the letter at a comma, so the option is the letter alone", () => {
    expect(namedOptionOf("read as option A, not B")).toBe("A");
  });

  it("matches the words in any case", () => {
    expect(namedOptionOf("Read As Option c")).toBe("c");
  });

  it("returns undefined for a reading that names no option", () => {
    expect(namedOptionOf("approve the recommendation")).toBeUndefined();
  });
});

describe("labelOf reads an option's letter, the text before its colon", () => {
  it("returns the text before the colon", () => {
    expect(labelOf("A: Postgres")).toBe("A");
  });

  it("returns the whole option when it has no colon", () => {
    expect(labelOf("B")).toBe("B");
  });

  it("trims the space before the colon", () => {
    expect(labelOf(" C : SQLite")).toBe("C");
  });
});
