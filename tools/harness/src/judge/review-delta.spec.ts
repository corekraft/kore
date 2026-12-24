import { beforeEach, describe, expect, it, vi } from "vitest";
import { withoutSender } from "../sender/index.js";
import type { PrView } from "./checks.js";
import { earlierReview } from "./review-delta.js";
import { sendBackReason } from "./send-back.js";

vi.mock("../sender/index.js", () => ({
  withoutSender: vi.fn<(body: string) => string>(),
}));
vi.mock("./send-back.js", () => ({
  sendBackReason: vi.fn<(body: string) => string | undefined>(),
}));

const HEAD = "cccccccc33333333cccccccc33333333cccccccc";
const comment = (body: string) => ({
  body,
  author: "junners",
  createdAt: "2026-12-01T10:00:00Z",
});
const view = (...bodies: string[]): PrView => ({
  baseSha: "",
  body: "",
  comments: bodies.map(comment),
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
});
const verdict = (head: string, ...findings: string[]) =>
  [
    `principles-review: ${findings.length} violations (head ${head})`,
    ...findings.map((f) => `- ${f}`),
  ].join("\n");

beforeEach(() => {
  vi.mocked(withoutSender).mockImplementation((body) => body);
  vi.mocked(sendBackReason).mockReturnValue(undefined);
});

describe("earlierReview finds the last verdict on another head", () => {
  it("names the head and the findings of the newest verdict whose head is not the current one", () => {
    const found = earlierReview(
      view(
        verdict("11111111", "old.ts:1 | r | w | f"),
        verdict("aaaaaaaa", "a.ts:1 | r | w | f", "b.ts:2 | r | w | f"),
      ),
    );
    expect(found).toEqual({
      head: "aaaaaaaa",
      findings: ["a.ts:1 | r | w | f", "b.ts:2 | r | w | f"],
      sendBack: undefined,
    });
  });

  it("reads a clean verdict as no findings", () => {
    expect(
      earlierReview(view("principles-review: No violations. (head aaaaaaaa)")),
    ).toMatchObject({ head: "aaaaaaaa", findings: [] });
  });

  it("skips a verdict on the current head and takes the one before it", () => {
    expect(
      earlierReview(
        view(verdict("aaaaaaaa", "a.ts:1 | r | w | f"), verdict("cccccccc")),
      ),
    ).toMatchObject({ head: "aaaaaaaa" });
  });

  it("is undefined when the only verdict is on the current head", () => {
    expect(earlierReview(view(verdict("cccccccc")))).toBeUndefined();
  });

  it("is undefined with no verdict comment at all", () => {
    expect(
      earlierReview(view("looks good to me", "head aaaaaaaa")),
    ).toBeUndefined();
    expect(earlierReview(view())).toBeUndefined();
  });

  it("is undefined for a verdict that names no head, since the delta has no start", () => {
    expect(
      earlierReview(view("principles-review: No violations.")),
    ).toBeUndefined();
  });

  it("reads a verdict past its sender line", () => {
    vi.mocked(withoutSender).mockImplementation((body) =>
      body.replace(/^sender:.*\n/, ""),
    );
    expect(
      earlierReview(view(`sender: x\n${verdict("aaaaaaaa")}`)),
    ).toMatchObject({ head: "aaaaaaaa" });
  });
});

describe("earlierReview carries the judge's newest send-back reason", () => {
  it("adds the reason of the newest send-back comment", () => {
    vi.mocked(sendBackReason).mockImplementation((body) =>
      body.startsWith("SB ") ? body.slice(3) : undefined,
    );
    expect(
      earlierReview(
        view(verdict("aaaaaaaa"), "SB first", "SB second", "chatter"),
      ),
    ).toMatchObject({ sendBack: "second" });
  });
});

describe("earlierReview reads a verdict and a send-back only from a trusted account", () => {
  const TRUST = { owner: "junners" };
  const typed = (body: string, author: string): PrView["comments"][number] => ({
    ...comment(body),
    author,
    type: "User",
  });
  const withView = (comments: PrView["comments"]): PrView => ({
    ...view(),
    comments,
  });

  it("ignores a verdict from an account outside the trusted set", () => {
    const outside = withView([
      typed(verdict("aaaaaaaa", "a.ts:1 | r | w | f"), "someone"),
    ]);
    expect(earlierReview(outside, TRUST)).toBeUndefined();
  });

  it("ignores a send-back from an account outside the trusted set", () => {
    vi.mocked(sendBackReason).mockImplementation((body) =>
      body.startsWith("SB ") ? body.slice(3) : undefined,
    );
    const mixed = withView([
      typed(verdict("aaaaaaaa"), "junners"),
      typed("SB stop", "someone"),
    ]);
    expect(earlierReview(mixed, TRUST)).toMatchObject({
      head: "aaaaaaaa",
      sendBack: undefined,
    });
  });
});
