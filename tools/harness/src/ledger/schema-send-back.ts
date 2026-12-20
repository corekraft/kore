import type { Kind } from "./schema.js";

const SEND_BACK_KINDS: readonly Kind[] = ["send-back"];

export const SEND_BACK_CATEGORIES = [
  "declaration",
  "pattern-mismatch",
  "failed-check",
  "conflict",
  "missing-proof",
  "rule-break",
  "scope",
  "wrong-statement",
  "intent-mismatch",
  "other",
] as const;
export type SendBackCategory = (typeof SEND_BACK_CATEGORIES)[number];

export const SEND_BACK_RULES = [
  {
    field: "category",
    check: (v: unknown) => SEND_BACK_CATEGORIES.includes(v as SendBackCategory),
    hint: `must be one of ${SEND_BACK_CATEGORIES.join(", ")}`,
    kinds: SEND_BACK_KINDS,
    optional: true,
  },
] as const;
