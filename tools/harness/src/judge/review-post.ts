import type { PrComment, PrView } from "./checks.js";
import { JudgeError } from "./errors.js";
import { formatSender, withoutSender, type Sender } from "../sender/index.js";
import { isListedReviewer } from "./reviewers.js";
import { withoutReviewRunLine } from "./review-run-line.js";
import {
  reviewBody,
  VERDICT_HEAD_LENGTH,
  verdictText,
} from "./review-verdict.js";

export interface ReviewRequest {
  pr: number;
  head?: string | undefined;
  findings: readonly string[];
  dryRun: boolean;
  sender: Sender;
  reviewers?: readonly string[] | undefined;
  runLine?: string | undefined;
}

export interface ReviewPosted {
  pr: number;
  head: string;
  verdict: string;
  count: number;
  body: string;
  posted: boolean;
  url?: string;
}

function requirePresentHead(pr: number, named: string, present: string): void {
  if (named.toLowerCase() !== present.toLowerCase()) {
    throw new JudgeError(
      `PR #${pr}'s present head is ${present}, not the named head ${named} that the reviewer read. Nothing was posted. Review the new head ${present}, then rerun \`harness review post ${pr} --head ${present}\`.`,
    );
  }
}

export async function postReview(
  request: ReviewRequest,
  view: PrView,
  comment: (body: string) => Promise<string>,
): Promise<ReviewPosted> {
  if (request.head !== undefined) {
    requirePresentHead(request.pr, request.head, view.headSha);
  }
  const headSha = request.head ?? view.headSha;
  const verdict = [
    reviewBody(headSha, request.findings),
    ...(request.runLine === undefined ? [] : [request.runLine]),
  ].join("\n");
  const body = `${formatSender(request.sender)}\n${verdict}`;
  const summary = {
    pr: request.pr,
    head: headSha.slice(0, VERDICT_HEAD_LENGTH),
    verdict: verdictText(request.findings.length),
    count: request.findings.length,
    body,
  };
  const counts = (account: PrComment): boolean =>
    request.reviewers === undefined ||
    isListedReviewer(account, request.reviewers);
  const comparable = (text: string): string =>
    request.runLine === undefined ? withoutReviewRunLine(text) : text.trim();
  const already = view.comments.some(
    (c) => counts(c) && comparable(withoutSender(c.body)) === verdict,
  );
  if (request.dryRun || already) {
    return { ...summary, posted: false };
  }
  return { ...summary, posted: true, url: await comment(body) };
}
