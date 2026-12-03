import { DecisionError } from "./decision.js";

export interface SupersessionPorts {
  readonly issueLabels: (
    number: number,
  ) => Promise<{ labels: readonly string[] } | { error: string }>;
  readonly supersede: (event: {
    number: number;
    supersedes: number;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
}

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
