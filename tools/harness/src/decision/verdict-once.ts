import type { Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import { renderVerdict, type Verdict, type Writer } from "./markers.js";
import {
  postedVerdictOf,
  type PostedVerdict,
  type VerdictPorts,
  type VerdictRecord,
} from "./verdict-ports.js";

export interface VerdictOnce {
  readonly sender: Sender;
  readonly writer: Writer;
  readonly verdict: Verdict;
  readonly event: VerdictRecord;
}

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
