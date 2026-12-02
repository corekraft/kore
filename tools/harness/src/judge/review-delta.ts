import { withoutSender } from "../sender/index.js";
import type { PrView } from "./checks.js";
import { NAMED_HEAD, VERDICT_LINE } from "./review-verdict.js";
import { sendBackReason } from "./send-back.js";

/** What the last review of a PR left: the head it reviewed, its findings, and the judge's newest send-back reason. */
export interface EarlierReview {
  /** The head the verdict names, at the length the verdict wrote it. */
  head: string;
  /** The finding lines of the verdict, without their `- `; empty for a clean verdict. */
  findings: string[];
  /** The newest send-back reason on the PR, if the judge sent it back. */
  sendBack: string | undefined;
}

/** The finding lines after a verdict's own line: each is `- ` then the finding. */
function findingsAfter(text: string, line: RegExpExecArray): string[] {
  return text
    .slice(line.index + line[0].length)
    .split("\n")
    .filter((row) => row.startsWith("- "))
    .map((row) => row.slice(2).trim());
}

/**
 * The last verdict on the PR that is for another head than the current one, with the newest send-back
 * reason, or undefined when there is none and the review is a first one. gh lists comments oldest first,
 * so the newest is read first. A verdict that names no head is passed over: the change since it
 * cannot be found.
 */
export function earlierReview(view: PrView): EarlierReview | undefined {
  const bodies = view.comments.map((c) => withoutSender(c.body)).reverse();
  for (const text of bodies) {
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
    };
  }
  return undefined;
}
