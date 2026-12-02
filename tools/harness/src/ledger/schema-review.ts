import type { Kind } from "./schema.js";

export const isBranchReview = (
  raw: Readonly<Record<string, unknown>>,
): boolean =>
  raw["kind"] === "review.run" &&
  typeof raw["label"] === "string" &&
  /^branch:[a-f0-9]{40}$/.test(raw["label"]);

const REVIEW_KINDS: readonly Kind[] = ["review.run"];

const isCount = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;

export const RULE_LABEL_LENGTH = 32;
export const MAX_RULE_LABELS = 10;

const LABEL = new RegExp(`^[a-z0-9-]{1,${RULE_LABEL_LENGTH}}$`);

function isRuleList(v: unknown): boolean {
  if (typeof v !== "string") {
    return false;
  }
  const labels = v.split(",");
  return labels.length <= MAX_RULE_LABELS && labels.every((l) => LABEL.test(l));
}

export const REVIEW_RULES = [
  {
    field: "findings",
    check: isCount,
    hint: "must be a whole number, 0 or more",
    kinds: REVIEW_KINDS,
    optional: true,
  },
  {
    field: "rules",
    check: isRuleList,
    hint: `must be 1 to ${MAX_RULE_LABELS} comma-separated labels of at most ${RULE_LABEL_LENGTH} lowercase letters, digits or -`,
    kinds: REVIEW_KINDS,
    optional: true,
  },
] as const;
