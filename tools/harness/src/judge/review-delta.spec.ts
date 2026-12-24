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
      undefined,
    );
    expect(found).toEqual({
      head: "aaaaaaaa",
      findings: ["a.ts:1 | r | w | f", "b.ts:2 | r | w | f"],
      sendBack: undefined,
    });
  });

  it("reads the review-run line of that verdict, and no line for a verdict posted before the line", () => {
    const full = "aaaaaaaa55555555aaaaaaaa55555555aaaaaaaa";
    const bundle = "dddddddd66666666dddddddd66666666dddddddd";
    const withLine = earlierReview(
      view(
        `${verdict("aaaaaaaa")}\nreview-run: worktree fix-x at ${full}, bundle ${bundle}`,
      ),
      undefined,
    );
    const without = earlierReview(view(verdict("aaaaaaaa")), undefined);

    expect(withLine?.line).toEqual({ branch: "fix-x", head: full, bundle });
    expect(without?.line).toBeUndefined();
  });

  it("reads a clean verdict as no findings", () => {
    expect(
      earlierReview(
        view("principles-review: No violations. (head aaaaaaaa)"),
        undefined,
      ),
    ).toMatchObject({ head: "aaaaaaaa", findings: [] });
  });

  it("skips a verdict on the current head and takes the one before it", () => {
    expect(
      earlierReview(
        view(verdict("aaaaaaaa", "a.ts:1 | r | w | f"), verdict("cccccccc")),
        undefined,
      ),
    ).toMatchObject({ head: "aaaaaaaa" });
  });

  it("is undefined when the only verdict is on the current head", () => {
    expect(earlierReview(view(verdict("cccccccc")), undefined)).toBeUndefined();
  });

  it("is undefined with no verdict comment at all", () => {
    expect(
      earlierReview(view("looks good to me", "head aaaaaaaa"), undefined),
    ).toBeUndefined();
    expect(earlierReview(view(), undefined)).toBeUndefined();
  });

  it("is undefined for a verdict that names no head, since the delta has no start", () => {
    expect(
      earlierReview(view("principles-review: No violations."), undefined),
    ).toBeUndefined();
  });

  it("reads a verdict past its sender line", () => {
    vi.mocked(withoutSender).mockImplementation((body) =>
      body.replace(/^sender:.*\n/, ""),
    );
    expect(
      earlierReview(view(`sender: x\n${verdict("aaaaaaaa")}`), undefined),
    ).toMatchObject({ head: "aaaaaaaa" });
  });
});

describe("earlierReview reads a verdict only from the listed reviewers", () => {
  const by = (author: string, body: string) => ({
    body,
    author,
    createdAt: "2026-12-01T10:00:00Z",
  });
  const viewBy = (...comments: ReturnType<typeof by>[]): PrView => ({
    baseSha: "",
    body: "",
    comments,
    headCommittedAt: undefined,
    headSha: HEAD,
    rollup: [],
  });

  it("skips a newer verdict from an account that is not listed and gives the listed one before it", () => {
    const found = earlierReview(
      viewBy(
        by("reviewer-bot", verdict("aaaaaaaa", "listed finding")),
        by("stranger", verdict("bbbbbbbb", "unlisted finding")),
      ),
      ["reviewer-bot"],
    );
    expect(found).toMatchObject({
      head: "aaaaaaaa",
      findings: ["listed finding"],
    });
  });

  it("gives no earlier verdict when only an account that is not listed posted one", () => {
    expect(
      earlierReview(viewBy(by("stranger", verdict("aaaaaaaa"))), [
        "reviewer-bot",
      ]),
    ).toBeUndefined();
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
        undefined,
      ),
    ).toMatchObject({ sendBack: "second" });
  });
});
