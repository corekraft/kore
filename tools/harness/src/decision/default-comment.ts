// The comment a decision default posts on its issue (plan 18, #2264). Pure: it returns the comment's body without
// the sender line, which the caller adds through signedBody. isPostedDefault reads the same leading phrases, so a
// rerun finds the comment it already posted and posts nothing new.

/** The unblock counter's result the comment names: the open issues that transitively wait on the decision, and those now directly ready. */
export interface UnblockSummary {
  readonly dependents: readonly number[];
  readonly ready: readonly number[];
}

/** The flag that holds a run to audit: decision-default-on-silence when it is off, or decision-two-way-check when only that one is off. */
export type AuditFlag =
  "decision-default-on-silence" | "decision-two-way-check";

/** One comment a decision default posts: the audit's would-default, the close, or the one-way hand-over with its reasons. */
export type DefaultComment =
  | {
      readonly kind: "would-default";
      readonly option: string;
      /** The flag that holds the run to audit, so the comment names the one that is actually off. */
      readonly off: AuditFlag;
      readonly unblock: UnblockSummary;
    }
  | {
      readonly kind: "defaulted";
      readonly option: string;
      readonly unblock: UnblockSummary;
    }
  | { readonly kind: "one-way"; readonly reasons: readonly string[] };

/** The phrase each comment kind opens its body with, which isPostedDefault reads for a rerun. */
const LEAD: Record<DefaultComment["kind"], string> = {
  "would-default": "Would default: ",
  defaulted: "Defaulted: ",
  "one-way": "Not defaulted: ",
};

/** The audit's reason, as a clause, for each flag that can hold a run to audit. */
const AUDIT_REASON: Record<AuditFlag, string> = {
  "decision-default-on-silence": "decision-default-on-silence is off",
  "decision-two-way-check":
    "decision-default-on-silence is on, but decision-two-way-check is off",
};

/** The issues as `#n, #m`, or `none` when the list is empty. */
function issues(numbers: readonly number[]): string {
  return numbers.length === 0
    ? "none"
    : numbers.map((number) => `#${number}`).join(", ");
}

/** The sentence naming the open issues the decision unblocks, opening with the given phrase in its tense. */
function unblocks(
  phrase: "Closing it would transitively unblock" | "It transitively unblocks",
  unblock: UnblockSummary,
): string {
  if (unblock.dependents.length === 0) {
    return `${phrase} no open issues.`;
  }
  const count = unblock.dependents.length;
  const noun = count === 1 ? "open issue" : "open issues";
  return `${phrase} ${count} ${noun}: ${issues(unblock.dependents)}. Directly ready: ${issues(unblock.ready)}.`;
}

/** The body of one decision default comment, without its sender line. */
export function renderDefaultComment(comment: DefaultComment): string {
  if (comment.kind === "would-default") {
    return `${LEAD[comment.kind]}option ${comment.option}, the recommendation on silence. Audit only: ${AUDIT_REASON[comment.off]}, so the decision stays open and nothing is closed or relabelled.\n${unblocks("Closing it would transitively unblock", comment.unblock)}`;
  }
  if (comment.kind === "defaulted") {
    return `${LEAD[comment.kind]}option ${comment.option}, the recommendation on silence, after the silence period and a passing re-check against main. The decision is closed.\n${unblocks("It transitively unblocks", comment.unblock)}`;
  }
  return `${LEAD[comment.kind]}the re-check failed, so the decision stays open for the owner with decision:one-way-wait.\n${comment.reasons.map((reason) => `- ${reason}`).join("\n")}`;
}

/** Whether a posted comment is of this kind: one of its lines starts with the kind's phrase. */
export function isPostedDefault(
  posted: readonly string[],
  kind: DefaultComment["kind"],
): boolean {
  const lead = LEAD[kind];
  return posted.some((body) =>
    body.split("\n").some((line) => line.startsWith(lead)),
  );
}
