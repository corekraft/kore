import { withoutSender } from "../sender/index.js";
import { NAMED_HEAD, TRAILING_HEAD, VERDICT_LINE } from "./review-verdict.js";

export interface ReviewComment {
  body: string;
  author: string;
  createdAt: string;
}

export interface ReviewView {
  headSha: string;
  headCommittedAt: string | undefined;
  comments: readonly ReviewComment[];
}

export interface ReviewVerdict {
  result: "pass" | "fail" | "missing" | "unverified";
  detail?: string;
}

export function current(view: ReviewView, comment: ReviewComment): boolean {
  const named = NAMED_HEAD.exec(comment.body)?.[1]?.toLowerCase();
  if (named !== undefined) {
    return view.headSha.toLowerCase().startsWith(named);
  }
  return (
    view.headCommittedAt !== undefined &&
    Date.parse(comment.createdAt) > Date.parse(view.headCommittedAt)
  );
}

export function reviewCheck(
  view: ReviewView,
  reviewers: readonly string[],
): ReviewVerdict {
  const reviews = view.comments
    .map((c) => ({ ...c, body: withoutSender(c.body) }))
    .filter((c) => VERDICT_LINE.test(c.body));
  if (reviews.length === 0) {
    return {
      result: "missing",
      detail:
        "no `principles-review:` comment; run the principles-review agent and post its verdict as `principles-review: No violations.` or `principles-review: <n> violations`",
    };
  }
  const trusted = reviews
    .filter((c) => reviewers.includes(c.author) && current(view, c))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .at(-1);
  if (trusted === undefined) {
    return {
      result: "unverified",
      detail: `no principles-review comment from ${reviewers.join(" or ")} for the current head (name it as "head <sha>", or post it after the head commit); rerun the review on the current head`,
    };
  }
  const verdict = (VERDICT_LINE.exec(trusted.body)?.[1] ?? "")
    .replace(TRAILING_HEAD, "")
    .trim();
  return /^no violations\.?$/i.test(verdict)
    ? { result: "pass" }
    : { result: "fail", detail: verdict };
}
