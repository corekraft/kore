import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { readSender } from "../sender/index.js";
import { latestReply } from "./answer-reading.js";
import { authoredByOwner } from "./owner-reply.js";

vi.mock("./option-name.js");
vi.mock("../ledger/index.js", () => ({
  classifyDecisionReply: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
}));
vi.mock("./owner-reply.js", () => ({
  authoredByOwner: vi.fn(),
}));

const ISSUE = 2300;
const OWNER = "corekraft-owner";
const OTHER = "another-account";
const T1 = "2026-11-29T10:00:00.000Z";
const T2 = "2026-11-29T11:00:00.000Z";
const FREE = "maybe, check the flag";
const APPROVE = "approve";
const TAGGED_FREE = `sender: the main session (decision answer)\n${FREE}`;

const REPLIES: Record<string, DecisionReply> = {
  [FREE]: { kind: "free-text" },
  [APPROVE]: { kind: "approve" },
  [TAGGED_FREE]: { kind: "free-text" },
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
});

describe("latestReply takes the owner's latest reply, and no other login's", () => {
  const LATEST = { issue: ISSUE, owner: OWNER };

  it("returns the owner's approve with its time", () => {
    vi.mocked(authoredByOwner).mockReturnValue(true);

    expect(
      latestReply({
        ...LATEST,
        comments: [{ body: APPROVE, at: T1, login: OWNER }],
      }),
    ).toEqual({ reply: { kind: "approve" }, at: Date.parse(T1) });
  });

  it("returns the newest of the owner's replies by time, not by position", () => {
    vi.mocked(authoredByOwner).mockReturnValue(true);

    expect(
      latestReply({
        ...LATEST,
        comments: [
          { body: FREE, at: T2, login: OWNER },
          { body: APPROVE, at: T1, login: OWNER },
        ],
      }),
    ).toEqual({ reply: { kind: "free-text" }, at: Date.parse(T2) });
  });

  it("ignores an approve another login wrote, so it is no reply", () => {
    vi.mocked(authoredByOwner).mockReturnValue(false);

    expect(
      latestReply({
        ...LATEST,
        comments: [{ body: APPROVE, at: T1, login: OTHER }],
      }),
    ).toBeUndefined();
  });

  it("ignores an approve whose author could not be read", () => {
    vi.mocked(authoredByOwner).mockReturnValue(false);

    expect(
      latestReply({
        ...LATEST,
        comments: [{ body: APPROVE, at: T1, login: "" }],
      }),
    ).toBeUndefined();
  });

  it("keeps the owner's approve as the reply when another login replies after it", () => {
    vi.mocked(authoredByOwner).mockImplementation((login) => login === OWNER);

    expect(
      latestReply({
        ...LATEST,
        comments: [
          { body: APPROVE, at: T1, login: OWNER },
          { body: FREE, at: T2, login: OTHER },
        ],
      }),
    ).toEqual({ reply: { kind: "approve" }, at: Date.parse(T1) });
  });

  it("skips a tagged comment, which is a session's post and no reply", () => {
    vi.mocked(authoredByOwner).mockReturnValue(true);

    expect(
      latestReply({
        ...LATEST,
        comments: [{ body: TAGGED_FREE, at: T1, login: OWNER }],
      }),
    ).toBeUndefined();
  });
});
