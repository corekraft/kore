import type { Kind } from "./schema-kinds.js";

const UPSTREAM_KINDS: readonly Kind[] = ["guard.audit"];
const TEXT = /^[^\p{Cc}]{1,400}$/u;
const HINT = "must be 1-400 characters with no control characters";

const isText = (value: unknown) =>
  typeof value === "string" && TEXT.test(value);

export const UPSTREAM_RULES = [
  {
    field: "gate",
    check: isText,
    hint: HINT,
    kinds: UPSTREAM_KINDS,
    optional: true,
  },
  {
    field: "flags",
    check: isText,
    hint: HINT,
    kinds: UPSTREAM_KINDS,
    optional: true,
  },
] as const;
