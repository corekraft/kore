import { withoutSender } from "../sender/index.js";
import type { PrView } from "./checks.js";
import { reviewRunLineOf, type ReviewRunLine } from "./review-run-line.js";
import { isListedReviewer } from "./reviewers.js";
import { NAMED_HEAD, VERDICT_LINE } from "./review-verdict.js";
import { sendBackReason } from "./send-back.js";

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
  reviewers: readonly string[] | undefined,
): EarlierReview | undefined {
  const bodies = view.comments.map((c) => withoutSender(c.body)).reverse();
  const verdicts = view.comments
    .filter((c) => reviewers === undefined || isListedReviewer(c, reviewers))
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
