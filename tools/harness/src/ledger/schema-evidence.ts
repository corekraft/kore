import type { Kind } from "./schema-kinds.js";

const EVIDENCE_KINDS: readonly Kind[] = [
  "evidence.would-refuse",
  "evidence.would-pass-missing",
  "evidence.verdict",
];

export interface EvidenceOrigin {
  head: string;
}

export const EVIDENCE_RULES = [
  {
    field: "head",
    check: (v: unknown) => typeof v === "string" && /^[0-9a-f]{7,40}$/.test(v),
    hint: "must be a commit SHA of 7 to 40 lowercase hex digits",
    kinds: EVIDENCE_KINDS,
  },
] as const;
