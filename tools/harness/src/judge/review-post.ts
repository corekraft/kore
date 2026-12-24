import type { PrComment, PrView } from "./checks.js";
import { formatSender, withoutSender, type Sender } from "../sender/index.js";
import { isListedReviewer } from "./reviewers.js";
import {
  reviewBody,
  VERDICT_HEAD_LENGTH,
  verdictText,
} from "./review-verdict.js";

export interface ReviewRequest {
  pr: number;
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

export async function postReview(
  request: ReviewRequest,
  view: PrView,
  comment: (body: string) => Promise<string>,
): Promise<ReviewPosted> {
  const verdict = [
    reviewBody(view.headSha, request.findings),
    ...(request.runLine === undefined ? [] : [request.runLine]),
  ].join("\n");
  const body = `${formatSender(request.sender)}\n${verdict}`;
  const summary = {
    pr: request.pr,
    head: view.headSha.slice(0, VERDICT_HEAD_LENGTH),
    verdict: verdictText(request.findings.length),
    count: request.findings.length,
    body,
  };
  const counts = (account: PrComment): boolean =>
    request.reviewers === undefined ||
    isListedReviewer(account, request.reviewers);
  const already = view.comments.some(
    (c) => counts(c) && withoutSender(c.body).trim() === verdict,
  );
  if (request.dryRun || already) {
    return { ...summary, posted: false };
  }
  return { ...summary, posted: true, url: await comment(body) };
}
