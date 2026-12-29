import type { AuthorTrust } from "../marker-author/index.js";
import { withoutSender } from "../sender/index.js";
import type { PrView } from "./checks.js";
import { reviewRunLineOf, type ReviewRunLine } from "./review-run-line.js";
import { isListedReviewer } from "./reviewers.js";
import { NAMED_HEAD, VERDICT_LINE } from "./review-verdict.js";
import { ignoredSendBackLine, sendBackReason } from "./send-back.js";
import { trustedPrComments } from "./trusted-comments.js";

export { ignoredVerdictLine } from "./trusted-comments.js";

export type DeltaTrust = AuthorTrust | undefined;

export function ignoredSendBackOf(
  view: PrView,
  trust: DeltaTrust,
  pr: number,
): string | undefined {
  return ignoredSendBackLine(view.comments, trust, pr);
}

export interface EarlierReview {
  head: string;
  findings: string[];
  sendBack: string | undefined;
  line: ReviewRunLine | undefined;
}

function findingsAfter(text: string, line: RegExpExecArray): string[] {
  return text
    .slice(line.index + line[0].length)
    .split("\n")
    .filter((row) => row.startsWith("- "))
    .map((row) => row.slice(2).trim());
}

export function earlierReview(
  view: PrView,
  trust: DeltaTrust,
  reviewers: readonly string[],
): EarlierReview | undefined {
  const trusted = trustedPrComments(view.comments, trust);
  const bodies = trusted.map((c) => withoutSender(c.body)).reverse();
  const verdicts = trusted
    .filter((c) => isListedReviewer(c, reviewers))
    .map((c) => withoutSender(c.body))
    .reverse();
  for (const text of verdicts) {
    const line = VERDICT_LINE.exec(text);
    const head = NAMED_HEAD.exec(line?.[1] ?? "")?.[1];
    if (
      line === null ||
      head === undefined ||
      view.headSha.toLowerCase().startsWith(head.toLowerCase())
    ) {
      continue;
    }
    return {
      head,
      findings: findingsAfter(text, line),
      sendBack: bodies.map(sendBackReason).find((r) => r !== undefined),
      line: reviewRunLineOf(text),
    };
  }
  return undefined;
}
