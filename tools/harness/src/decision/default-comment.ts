export interface UnblockSummary {
  readonly dependents: readonly number[];
  readonly ready: readonly number[];
}

export type AuditFlag =
  "decision-default-on-silence" | "decision-two-way-check";

export type DefaultComment =
  | {
      readonly kind: "would-default";
      readonly option: string;
      readonly off: AuditFlag;
      readonly unblock: UnblockSummary;
    }
  | {
      readonly kind: "defaulted";
      readonly option: string;
      readonly unblock: UnblockSummary;
    }
  | { readonly kind: "one-way"; readonly reasons: readonly string[] }
  | {
      readonly kind: "one-way-unlabelled";
      readonly reasons: readonly string[];
    };

const LEAD: Record<DefaultComment["kind"], string> = {
  "would-default": "Would default: ",
  defaulted: "Defaulted: ",
  "one-way": "Not defaulted: ",
  "one-way-unlabelled": "Not defaulted, unlabelled: ",
};

const AUDIT_REASON: Record<AuditFlag, string> = {
  "decision-default-on-silence": "decision-default-on-silence is off",
  "decision-two-way-check":
    "decision-default-on-silence is on, but decision-two-way-check is off",
};

function issues(numbers: readonly number[]): string {
  return numbers.length === 0
    ? "none"
    : numbers.map((number) => `#${number}`).join(", ");
}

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

export function renderDefaultComment(comment: DefaultComment): string {
  if (comment.kind === "would-default") {
    return `${LEAD[comment.kind]}option ${comment.option}, the recommendation on silence. Audit only: ${AUDIT_REASON[comment.off]}, so the decision stays open and nothing is closed or relabelled.\n${unblocks("Closing it would transitively unblock", comment.unblock)}`;
  }
  if (comment.kind === "defaulted") {
    return `${LEAD[comment.kind]}option ${comment.option}, the recommendation on silence, after the silence period and a passing re-check against main. The decision is closed.\n${unblocks("It transitively unblocks", comment.unblock)}`;
  }
  const reasons = comment.reasons.map((reason) => `- ${reason}`).join("\n");
  if (comment.kind === "one-way-unlabelled") {
    return `${LEAD[comment.kind]}the re-check failed, so the decision stays open for the owner, with no decision:one-way-wait label: it returns to its default, or to the advisor when the brief names none, once the reasons below no longer hold.\n${reasons}`;
  }
  return `${LEAD[comment.kind]}the re-check failed, so the decision stays open for the owner with decision:one-way-wait.\n${reasons}`;
}

export function isPostedDefault(
  posted: readonly string[],
  kind: DefaultComment["kind"],
): boolean {
  const lead = LEAD[kind];
  return posted.some((body) =>
    body.split("\n").some((line) => line.startsWith(lead)),
  );
}
