import type { Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import {
  parseVerdict,
  renderVerdict,
  type Verdict,
  type Writer,
} from "./markers.js";
import {
  resumeCommand,
  type PostedVerdict,
  type VerdictPorts,
  type VerdictRecord,
} from "./verdict-ports.js";

// Posting a verdict is resumable (#2254): a verdict is identified by its challenger's session and the digest of
// the brief it was given on. A rerun that finds the same verdict on the issue posts nothing and records only
// the event a failed run left out, so decision.verdict and decision.route-checked are each recorded once.

/** A verdict this run is to post: the sender and writer it is posted under, the verdict, and its record. */
export interface VerdictToPost {
  readonly sender: Sender;
  readonly writer: Writer;
  readonly verdict: Verdict;
  readonly event: VerdictRecord;
}

/**
 * Posts the verdict as a comment on the brief issue, then records decision.verdict; or, when the same verdict
 * is already on the issue, posts nothing and records only what is missing. A different verdict from the same
 * session on the same digest is refused, since its route would be taken for the one already on record.
 */
export async function postOrResume(
  ports: VerdictPorts,
  given: VerdictToPost,
): Promise<PostedVerdict> {
  const { sender, writer, verdict, event } = given;
  const onIssue = await verdictOnIssue(
    ports,
    verdict.brief,
    writer.session,
    verdict.digest,
  );
  if (onIssue === undefined) {
    const url = await ports.comment(
      verdict.brief,
      renderVerdict(sender, writer, verdict),
    );
    await recordVerdict(ports, event, url);
    return posted(event, url, false);
  }
  if (!sameVerdict(onIssue.verdict, verdict)) {
    throw new DecisionError(
      `Session ${writer.session} already posted a verdict on brief #${verdict.brief} for this brief's digest, at ${onIssue.url}, with different text. Post the same verdict to resume; a changed brief has a new digest, so its verdict posts as usual.`,
    );
  }
  if (
    !(await ports.recorded(
      "decision.verdict",
      verdict.brief,
      writer.session,
      verdict.digest,
    ))
  ) {
    await recordVerdict(ports, event, onIssue.url);
  }
  return posted(event, onIssue.url, true);
}

/** The verdict a comment on the brief issue carries when it is this session's, for this digest, on this brief. */
async function verdictOnIssue(
  ports: VerdictPorts,
  issue: number,
  session: string,
  digest: string,
): Promise<{ url: string; verdict: Verdict } | undefined> {
  for (const comment of await ports.comments(issue)) {
    const parsed = parseVerdict(comment.body);
    if (
      parsed !== undefined &&
      parsed.writer.session === session &&
      parsed.verdict.brief === issue &&
      parsed.verdict.digest === digest
    ) {
      return { url: comment.url, verdict: parsed.verdict };
    }
  }
  return undefined;
}

/** Whether two verdicts say the same: the same door, tests, counter-argument, flags and brief digest. */
function sameVerdict(a: Verdict, b: Verdict): boolean {
  return (
    a.brief === b.brief &&
    a.door === b.door &&
    a.counterArgument === b.counterArgument &&
    a.escalates === b.escalates &&
    a.outsideProduct === b.outsideProduct &&
    a.digest === b.digest &&
    JSON.stringify(testsOf(a)) === JSON.stringify(testsOf(b))
  );
}

/** The four tests of a two-way verdict, in order; none for a one-way verdict. */
function testsOf(verdict: Verdict): boolean[] {
  return verdict.door === "two-way"
    ? [
        verdict.tests.flagOrNoChange,
        verdict.tests.revertable,
        verdict.tests.noExternalEffect,
        verdict.tests.destroysNothing,
      ]
    : [];
}

/** Records decision.verdict for a posted verdict; refused with its URL and the resume command when the ledger refuses it. */
async function recordVerdict(
  ports: VerdictPorts,
  event: VerdictRecord,
  url: string,
): Promise<void> {
  const recorded = await ports.record(event);
  if (!recorded.ok) {
    throw new DecisionError(
      `The verdict was posted at ${url}, but its event was not recorded: ${recorded.message} Rerun ${resumeCommand(event.number)} with the same verdict on stdin: it posts nothing and records only the missing event.`,
    );
  }
}

function posted(
  event: VerdictRecord,
  url: string,
  reused: boolean,
): PostedVerdict {
  return {
    number: event.number,
    url,
    door: event.door,
    escalates: event.escalates,
    outsideProduct: event.outsideProduct,
    reused,
    session: event.session,
    digest: event.digest,
  };
}
