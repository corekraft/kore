import { beforeEach, describe, expect, it, vi } from "vitest";
import { classifyDecisionReply } from "../ledger/index.js";
import type { AnswerComment, AnswerInput } from "./answer.js";
import { approvedInputOf, approveAllsOf, repliedSince } from "./approve-all.js";
import { authoredByOwner } from "./owner-reply.js";

vi.mock("../ledger/index.js", () => ({
  classifyDecisionReply: vi.fn(),
  OWNER_ITEMS_ISSUE: 1923,
}));
vi.mock("./inbox.js", () => ({ INBOX_BLOCK: "decision-inbox" }));
vi.mock("./owner-reply.js", () => ({ authoredByOwner: vi.fn() }));

const OWNER = "corekraft-owner";
const OTHER = "another-account";

beforeEach(() => {
  vi.mocked(authoredByOwner).mockImplementation(
    (login, owner) => login === owner,
  );
});

describe("approveAllsOf finds the owner's untagged approve all replies", () => {
  it("returns each untagged approve all with its time, oldest first", () => {
    vi.mocked(classifyDecisionReply).mockImplementation((body, _issue, at) =>
      body === "approve all"
        ? { kind: "approve-all", at }
        : { kind: "free-text" },
    );
    const comments: AnswerComment[] = [
      { body: "approve all", at: "2026-11-29T06:00:00Z", login: OWNER },
      { body: "something else", at: "2026-11-29T05:00:00Z", login: OWNER },
      { body: "approve all", at: "2026-11-29T04:00:00Z", login: OWNER },
    ];

    expect(approveAllsOf(comments, OWNER)).toEqual([
      { at: "2026-11-29T04:00:00Z" },
      { at: "2026-11-29T06:00:00Z" },
    ]);
  });

  it("does nothing with a tagged approve all, which the classifier reads as no reply", () => {
    vi.mocked(classifyDecisionReply).mockReturnValue(undefined);
    const tagged: AnswerComment = {
      body: "sender: the main session (lane)\napprove all",
      at: "2026-11-29T04:00:00Z",
      login: OWNER,
    };

    expect(approveAllsOf([tagged], OWNER)).toEqual([]);
    expect(classifyDecisionReply).toHaveBeenCalledWith(
      tagged.body,
      1923,
      tagged.at,
    );
  });

  it("skips an untagged reply that is not approve all", () => {
    vi.mocked(classifyDecisionReply).mockReturnValue({ kind: "approve" });

    expect(
      approveAllsOf(
        [{ body: "approve", at: "2026-11-29T04:00:00Z", login: OWNER }],
        OWNER,
      ),
    ).toEqual([]);
  });

  it("lists no approve all that another login or an unreadable author wrote", () => {
    vi.mocked(classifyDecisionReply).mockImplementation(
      (_body, _issue, at) => ({
        kind: "approve-all",
        at,
      }),
    );
    const comments: AnswerComment[] = [
      { body: "approve all", at: "2026-11-29T06:00:00Z", login: OWNER },
      { body: "approve all", at: "2026-11-29T05:00:00Z", login: OTHER },
      { body: "approve all", at: "2026-11-29T04:00:00Z", login: "" },
    ];

    expect(approveAllsOf(comments, OWNER)).toEqual([
      { at: "2026-11-29T06:00:00Z" },
    ]);
  });
});

describe("repliedSince finds an owner reply made after an approve all", () => {
  it("is true when the owner replied to the decision after the approve all", () => {
    vi.mocked(classifyDecisionReply).mockReturnValue({ kind: "hold" });
    const comments: AnswerComment[] = [
      { body: "hold", at: "2026-11-29T05:00:00Z", login: OWNER },
    ];

    expect(repliedSince(comments, 2254, "2026-11-29T04:00:00Z", OWNER)).toBe(
      true,
    );
    expect(classifyDecisionReply).toHaveBeenCalledWith(
      "hold",
      2254,
      "2026-11-29T05:00:00Z",
    );
  });

  it("is false when the only later comment is tagged, since a session's post is not the owner's reply", () => {
    vi.mocked(classifyDecisionReply).mockReturnValue(undefined);
    const comments: AnswerComment[] = [
      {
        body: "sender: the main session (decision answer)",
        at: "2026-11-29T05:00:00Z",
        login: OWNER,
      },
    ];

    expect(repliedSince(comments, 2254, "2026-11-29T04:00:00Z", OWNER)).toBe(
      false,
    );
  });

  it("is false when the owner's only reply came before the approve all", () => {
    vi.mocked(classifyDecisionReply).mockReturnValue({ kind: "approve" });
    const comments: AnswerComment[] = [
      { body: "approve", at: "2026-11-29T03:00:00Z", login: OWNER },
    ];

    expect(repliedSince(comments, 2254, "2026-11-29T04:00:00Z", OWNER)).toBe(
      false,
    );
  });

  it("is false when the only later reply was written by another login", () => {
    vi.mocked(classifyDecisionReply).mockReturnValue({ kind: "hold" });
    const comments: AnswerComment[] = [
      { body: "hold", at: "2026-11-29T05:00:00Z", login: OTHER },
    ];

    expect(repliedSince(comments, 2254, "2026-11-29T04:00:00Z", OWNER)).toBe(
      false,
    );
  });
});

describe("approvedInputOf makes the approve all an approve reply on the decision", () => {
  it("appends an approve reply the owner login wrote at the approve all's time, after the decision's own comments", () => {
    const input = {
      issue: 2254,
      state: "open",
      brief: undefined,
      owner: OWNER,
      comments: [
        { body: "question?", at: "2026-11-29T01:00:00Z", login: OWNER },
      ],
      graph: [],
      env: {},
    } as unknown as AnswerInput;

    const approved = approvedInputOf(input, "2026-11-29T04:00:00Z");

    expect(approved.comments).toEqual([
      { body: "question?", at: "2026-11-29T01:00:00Z", login: OWNER },
      { body: "approve", at: "2026-11-29T04:00:00Z", login: OWNER },
    ]);
    expect(approved.issue).toBe(2254);
  });

  it("leaves the decision's own input as it was given", () => {
    const comments = [
      { body: "question?", at: "2026-11-29T01:00:00Z", login: OWNER },
    ];
    const input = {
      issue: 2254,
      state: "open",
      brief: undefined,
      owner: OWNER,
      comments,
      graph: [],
      env: {},
    } as unknown as AnswerInput;

    approvedInputOf(input, "2026-11-29T04:00:00Z");

    expect(comments).toHaveLength(1);
  });
});
