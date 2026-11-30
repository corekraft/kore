import { DecisionError } from "./decision.js";

/**
 * A brief that names the decision it supersedes (#2777). The earlier issue is checked before anything is
 * filed, and decision.superseded is recorded only after the brief and its brief-posted event are on record.
 */

/** The ports a supersession reads and writes: the earlier issue's labels, and decision.superseded. */
export interface SupersessionPorts {
  /** The labels of an issue, read from GitHub; an error names what is wrong and the fix when it cannot be read. */
  readonly issueLabels: (
    number: number,
  ) => Promise<{ labels: readonly string[] } | { error: string }>;
  /** Records decision.superseded: the new brief's issue and the earlier decision's issue it supersedes. */
  readonly supersede: (event: {
    number: number;
    supersedes: number;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
}

/**
 * Refuses, with nothing filed, an earlier issue that GitHub cannot read or that is not labelled `label`. The
 * brief's own number is never such an issue, since the brief is filed after this check, so naming the brief
 * itself is refused here too.
 */
export async function checkSuperseded(
  ports: Pick<SupersessionPorts, "issueLabels">,
  issue: number,
  label: string,
): Promise<void> {
  const read = await ports.issueLabels(issue);
  if ("error" in read) {
    throw new DecisionError(read.error);
  }
  if (!read.labels.includes(label)) {
    throw new DecisionError(
      `Issue #${issue} is not a shape:decision issue, so this brief cannot supersede it, and nothing is filed. Give --supersedes the number of an earlier decision issue, one labelled ${label}, then rerun.`,
    );
  }
}

/**
 * Records decision.superseded for the filed brief. Refused, with its URL and the reason, when the event is not
 * recorded. The refusal names the rerun that records it: the same brief with the same --supersedes finds the
 * brief already filed and records only the missing event, so the brief is never filed twice (#2777).
 */
export async function recordSupersession(
  ports: Pick<SupersessionPorts, "supersede">,
  filed: { number: number; url: string },
  supersedes: number,
): Promise<void> {
  const superseded = await ports.supersede({
    number: filed.number,
    supersedes,
  });
  if (!superseded.ok) {
    throw new DecisionError(
      `The brief was filed at ${filed.url}, and decision.brief-posted was recorded, but decision.superseded was not recorded: ${superseded.message} Fix the ledger error named above, then rerun the same command with --supersedes ${supersedes} and the same brief: it finds the brief already filed and records only decision.superseded, so do not file the brief by hand.`,
    );
  }
}
