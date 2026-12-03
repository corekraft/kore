import type { Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";
import {
  parseVerdict,
  renderVerdict,
  type Verdict,
  type Writer,
} from "./markers.js";
import {
  postedVerdictOf,
  resumeCommand,
  type PostedVerdict,
  type VerdictPorts,
  type VerdictRecord,
} from "./verdict-ports.js";

export interface VerdictToPost {
  readonly sender: Sender;
  readonly writer: Writer;
  readonly verdict: Verdict;
  readonly event: VerdictRecord;
}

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
    return postedVerdictOf(event, verdict.digest, url, false);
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
  return postedVerdictOf(event, verdict.digest, onIssue.url, true);
}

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
