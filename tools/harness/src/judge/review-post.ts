import type { PrView } from "./checks.js";
import { formatSender, withoutSender, type Sender } from "../sender/index.js";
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
  const verdict = reviewBody(view.headSha, request.findings);
  const body = `${formatSender(request.sender)}\n${verdict}`;
  const summary = {
    pr: request.pr,
    head: view.headSha.slice(0, VERDICT_HEAD_LENGTH),
    verdict: verdictText(request.findings.length),
    count: request.findings.length,
    body,
  };
  const already = view.comments.some(
    (c) => withoutSender(c.body).trim() === verdict,
  );
  if (request.dryRun || already) {
    return { ...summary, posted: false };
  }
  return { ...summary, posted: true, url: await comment(body) };
}
