import type { Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import { renderVerdict, type Verdict, type Writer } from "./markers.js";
import {
  postedVerdictOf,
  type PostedVerdict,
  type VerdictPorts,
  type VerdictRecord,
} from "./verdict-ports.js";

// The verdict post with decision-two-way-check off (#2254) is main's post: one comment, then decision.verdict.
// It reads no comment on the issue, checks no record and resumes nothing, so a failed record names the URL and
// says not to post it again.

/** A verdict to post as main does: the sender and writer it is posted under, the verdict, and its record. */
export interface VerdictOnce {
  readonly sender: Sender;
  readonly writer: Writer;
  readonly verdict: Verdict;
  readonly event: VerdictRecord;
}

/** Posts the verdict as a comment on the brief issue, then records decision.verdict as main does. */
export async function postOnce(
  ports: VerdictPorts,
  given: VerdictOnce,
): Promise<PostedVerdict> {
  const { sender, writer, verdict, event } = given;
  const url = await ports.comment(
    verdict.brief,
    renderVerdict(sender, writer, verdict),
  );
  const recorded = await ports.record(event);
  if (!recorded.ok) {
    throw new DecisionError(
      `The verdict was posted at ${url}, but its event was not recorded: ${recorded.message} Do not post it again.`,
    );
  }
  return postedVerdictOf(event, verdict.digest, url, false);
}
