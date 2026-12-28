import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrView } from "./checks.js";

vi.mock("../sender/index.js", () => ({
  withoutSender: vi.fn((body: string) =>
    body.replace(/^sender: [^\n]*\n/u, ""),
  ),
}));
vi.mock("./trusted-comments.js");
import {
  hasSentBack,
  ignoredSendBackLine,
  sendBackBody,
  sendBackHead,
  sentBackAt,
  sendBackReason,
} from "./send-back.js";
import { trustedPrComments } from "./trusted-comments.js";

beforeEach(() => {
  vi.mocked(trustedPrComments).mockImplementation((comments) => comments);
});

const TRUST = { owner: "junners" };
const fromUser = (body: string, author: string) => ({
  ...comment(body),
  author,
  type: "User",
});

const HEAD = "abc1234def5678abc1234def5678abc1234def56";

const view = (comments: PrView["comments"] = []): PrView => ({
  baseSha: "",
  body: "",
  comments,
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
});

const comment = (body: string) => ({
  body,
  author: "junners",
  createdAt: "2026-11-14T10:00:00Z",
});

describe("sendBackBody", () => {
  it("writes the reason after the send-back prefix and names the head commit", () => {
    expect(sendBackBody("the diff is empty", HEAD)).toBe(
      `Sent back by the judge: the diff is empty\n\nhead ${HEAD}`,
    );
  });
});

describe("hasSentBack", () => {
  it("is true when the PR already carries this reason for its current head", () => {
    const body = sendBackBody("the diff is empty", HEAD);
    expect(
      hasSentBack(view([comment(body)]), "the diff is empty", undefined),
    ).toBe(true);
  });

  it("is false when the PR has no comments, so a first send-back posts", () => {
    expect(hasSentBack(view(), "the diff is empty", undefined)).toBe(false);
  });

  it("is false for a send-back made against an older head, so the new head gets its own", () => {
    const older = sendBackBody("the diff is empty", "1111111");
    expect(
      hasSentBack(view([comment(older)]), "the diff is empty", undefined),
    ).toBe(false);
  });

  it("is false for a different reason on the same head", () => {
    const body = sendBackBody("the body has no declaration", HEAD);
    expect(
      hasSentBack(view([comment(body)]), "the diff is empty", undefined),
    ).toBe(false);
  });

  it("is true when the send-back carries its sender line first, so a rerun posts nothing", () => {
    const body = `sender: judge judge-x (judge send-back)\n${sendBackBody("the diff is empty", HEAD)}`;
    expect(
      hasSentBack(view([comment(body)]), "the diff is empty", undefined),
    ).toBe(true);
  });
});

describe("sendBackReason", () => {
  it("reads back the reason sendBackBody wrote, without the head line", () => {
    expect(sendBackReason(sendBackBody("the diff is empty", HEAD))).toBe(
      "the diff is empty",
    );
  });

  it("keeps a reason that runs over several lines", () => {
    expect(sendBackReason(sendBackBody("one\ntwo", HEAD))).toBe("one\ntwo");
  });

  it("is undefined for a comment that is not a send-back", () => {
    expect(
      sendBackReason("principles-review: No violations. (head abc1234)"),
    ).toBeUndefined();
  });
});

describe("sendBackHead", () => {
  it("reads the full head commit a send-back names", () => {
    expect(sendBackHead(sendBackBody("the diff is empty", HEAD))).toBe(HEAD);
  });

  it("reads the head of a send-back whose reason runs over several lines", () => {
    expect(sendBackHead(sendBackBody("one\n\nhead abc", HEAD))).toBe(HEAD);
  });

  it("is undefined for a comment that is not a send-back", () => {
    expect(sendBackHead("principles-review: No violations.")).toBeUndefined();
  });

  it("is undefined when a send-back names no head commit", () => {
    expect(
      sendBackHead("Sent back by the judge: the diff is empty"),
    ).toBeUndefined();
  });
});

describe("sentBackAt", () => {
  it("is the time of the newest comment that carries this reason for this head", () => {
    const body = sendBackBody("the diff is empty", HEAD);
    const older = comment(body);
    const newer = { ...comment(body), createdAt: "2026-11-15T10:00:00Z" };
    expect(
      sentBackAt(view([older, newer]), "the diff is empty", undefined),
    ).toBe("2026-11-15T10:00:00Z");
  });

  it("is undefined when the reason was never sent for this head", () => {
    const older = sendBackBody("the diff is empty", "1111111");
    expect(
      sentBackAt(view([comment(older)]), "the diff is empty", undefined),
    ).toBeUndefined();
  });
});

describe("hasSentBack and sentBackAt take a send-back only from the comments the trusted filter keeps", () => {
  const body = sendBackBody("the diff is empty", HEAD);

  it("gives the trust to the filter, and does not count a send-back the filter leaves out", () => {
    const outside = view([fromUser(body, "someone")]);
    vi.mocked(trustedPrComments).mockReturnValue([]);
    expect(hasSentBack(outside, "the diff is empty", TRUST)).toBe(false);
    expect(sentBackAt(outside, "the diff is empty", TRUST)).toBeUndefined();
    expect(trustedPrComments).toHaveBeenCalledWith(outside.comments, TRUST);
  });

  it("counts the send-back the filter keeps, at the time it was posted", () => {
    const owned = fromUser(body, "junners");
    vi.mocked(trustedPrComments).mockReturnValue([owned]);
    expect(hasSentBack(view([owned]), "the diff is empty", TRUST)).toBe(true);
    expect(sentBackAt(view([owned]), "the diff is empty", TRUST)).toBe(
      "2026-11-14T10:00:00Z",
    );
  });
});

describe("ignoredSendBackLine names a send-back that the filter left out, by count and pull request only", () => {
  const body = sendBackBody("the diff is empty", HEAD);

  it("prints one line with the count and the pull request, and no text or author", () => {
    const kept = fromUser("principles-review: none", "x");
    const comments = [fromUser(body, "someone"), kept];
    vi.mocked(trustedPrComments).mockReturnValue([kept]);
    const line = ignoredSendBackLine(comments, TRUST, 42);
    expect(line).toBe(
      "Left out 1 comment on PR #42 that starts like a send-back, because its author is not trusted (marker-known-authors).",
    );
    expect(line).not.toContain("someone");
    expect(line).not.toContain("diff is empty");
  });

  it("gives the filter the whole list, so one comment with no account cannot fail a list that is sound", () => {
    const accountless = { ...comment(body), author: "" };
    const kept = fromUser("hello", "junners");
    const comments = [accountless, kept];
    vi.mocked(trustedPrComments).mockReturnValue([kept]);
    expect(ignoredSendBackLine(comments, TRUST, 42)).toBe(
      "Left out 1 comment on PR #42 that starts like a send-back, because its author is not trusted (marker-known-authors).",
    );
    expect(trustedPrComments).toHaveBeenCalledWith(comments, TRUST);
  });

  it("prints nothing while the filter is off", () => {
    expect(
      ignoredSendBackLine([fromUser(body, "someone")], undefined, 42),
    ).toBeUndefined();
  });

  it("uses the plural and the same wording when the filter leaves out two send-backs", () => {
    const kept = fromUser("hello", "junners");
    const comments = [fromUser(body, "a"), fromUser(body, "b"), kept];
    vi.mocked(trustedPrComments).mockReturnValue([kept]);
    expect(ignoredSendBackLine(comments, TRUST, 42)).toBe(
      "Left out 2 comments on PR #42 that start like a send-back, because their authors are not trusted (marker-known-authors).",
    );
  });

  it("prints nothing when the filter leaves out no send-back", () => {
    const comments = [fromUser(body, "junners"), fromUser("hello", "x")];
    vi.mocked(trustedPrComments).mockReturnValue(comments);
    expect(ignoredSendBackLine(comments, TRUST, 42)).toBeUndefined();
  });

  it("counts a send-back that starts after a sender line, as a send-back the filter can leave out", () => {
    const withSender = `sender: judge judge-x (judge send-back)\n${body}`;
    vi.mocked(trustedPrComments).mockReturnValue([]);
    expect(
      ignoredSendBackLine([fromUser(withSender, "someone")], TRUST, 42),
    ).toBe(
      "Left out 1 comment on PR #42 that starts like a send-back, because its author is not trusted (marker-known-authors).",
    );
  });
});
