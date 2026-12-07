import { describe, expect, it, vi } from "vitest";
import type { PrView } from "./checks.js";

vi.mock("../sender/index.js", () => ({
  withoutSender: vi.fn((body: string) =>
    body.replace(/^sender: [^\n]*\n/u, ""),
  ),
}));
import {
  hasSentBack,
  sendBackBody,
  sendBackHead,
  sentBackAt,
  sendBackReason,
} from "./send-back.js";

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
    expect(hasSentBack(view([comment(body)]), "the diff is empty")).toBe(true);
  });

  it("is false when the PR has no comments, so a first send-back posts", () => {
    expect(hasSentBack(view(), "the diff is empty")).toBe(false);
  });

  it("is false for a send-back made against an older head, so the new head gets its own", () => {
    const older = sendBackBody("the diff is empty", "1111111");
    expect(hasSentBack(view([comment(older)]), "the diff is empty")).toBe(
      false,
    );
  });

  it("is false for a different reason on the same head", () => {
    const body = sendBackBody("the body has no declaration", HEAD);
    expect(hasSentBack(view([comment(body)]), "the diff is empty")).toBe(false);
  });

  it("is true when the send-back carries its sender line first, so a rerun posts nothing", () => {
    const body = `sender: judge judge-x (judge send-back)\n${sendBackBody("the diff is empty", HEAD)}`;
    expect(hasSentBack(view([comment(body)]), "the diff is empty")).toBe(true);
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
    expect(sentBackAt(view([older, newer]), "the diff is empty")).toBe(
      "2026-11-15T10:00:00Z",
    );
  });

  it("is undefined when the reason was never sent for this head", () => {
    const older = sendBackBody("the diff is empty", "1111111");
    expect(
      sentBackAt(view([comment(older)]), "the diff is empty"),
    ).toBeUndefined();
  });
});
