import type { CommitVerdict, RangeVerdict } from "./accept-rule.js";
import type { HeldCommit, ShadowLine } from "./shadow-record.js";

const HELD_LIMIT = 20;
const REASON_LIMIT = 3;

export function rangeFields(
  range: RangeVerdict,
): Pick<ShadowLine, "verdict" | "reasons" | "held" | "heldCount" | "apply"> {
  const apply = range.accepted
    ? range.commits.filter((commit) => commit.apply).map((commit) => commit.sha)
    : [];
  return {
    verdict: heldVerdict(range, apply),
    reasons: range.reasons,
    held: range.held.slice(0, HELD_LIMIT).map(heldEntry),
    heldCount: range.held.length,
    apply,
  };
}

function heldVerdict(
  range: RangeVerdict,
  apply: readonly string[],
): "hold" | "accept" | "current" {
  if (!range.accepted) {
    return "hold";
  }
  return apply.length > 0 ? "accept" : "current";
}

function heldEntry(commit: CommitVerdict): HeldCommit {
  return { sha: commit.sha, reasons: limitReasons(commit.reasons) };
}

function limitReasons(reasons: readonly string[]): string[] {
  if (reasons.length <= REASON_LIMIT) {
    return [...reasons];
  }
  return [
    ...reasons.slice(0, REASON_LIMIT),
    `and ${reasons.length - REASON_LIMIT} more`,
  ];
}
