import { vi } from "vitest";
import type { PrView } from "./checks.js";
import type { EarlierReview } from "./review-delta.js";
import type { ReviewPorts } from "./review-run.js";
import type { Sender } from "../sender/index.js";

export const HEAD_A = "aaaaaaaa11111111aaaaaaaa11111111aaaaaaaa";
export const HEAD_B = "bbbbbbbb22222222bbbbbbbb22222222bbbbbbbb";
export const WHO: Sender = { command: "review run" };
export const view = (headSha: string): PrView => ({
  baseSha: "",
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha,
  rollup: [],
});

export function ports() {
  return {
    view: vi.fn<ReviewPorts["view"]>(),
    deltaOn: vi.fn<ReviewPorts["deltaOn"]>(),
    trust: vi.fn<NonNullable<ReviewPorts["trust"]>>(),
    notice: vi.fn<NonNullable<ReviewPorts["notice"]>>(),
    reviewers: vi.fn<ReviewPorts["reviewers"]>(),
    listedReviewers: vi.fn<ReviewPorts["listedReviewers"]>(),
    comment: vi.fn<ReviewPorts["comment"]>(),
    spawn: vi.fn<ReviewPorts["spawn"]>(),
    wait: vi.fn<ReviewPorts["wait"]>(),
    read: vi.fn<ReviewPorts["read"]>(),
    close: vi.fn<ReviewPorts["close"]>(),
    record: vi.fn<ReviewPorts["record"]>(),
    runLine: vi.fn<ReviewPorts["runLine"]>(),
    bundleSound: vi.fn<ReviewPorts["bundleSound"]>(),
  };
}

export const EARLIER_FULL = "bbbbbbbb33333333bbbbbbbb33333333bbbbbbbb";
export const BUNDLE = "cccccccc44444444cccccccc44444444cccccccc";
export const EARLIER_LINE = {
  branch: "fix-x",
  head: EARLIER_FULL,
  bundle: BUNDLE,
};
export const NOW_LINE = `review-run: worktree fix-x at ${HEAD_A}, bundle ${BUNDLE}`;
export const EARLIER: EarlierReview = {
  head: "bbbbbbbb",
  findings: ["a.ts:1 | rule | wrong | fix", "b.ts:2 | rule | bad | fix"],
  sendBack: "the body has no declaration",
  line: EARLIER_LINE,
};
