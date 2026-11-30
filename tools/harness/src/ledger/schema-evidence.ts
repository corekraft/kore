import type { Kind } from "./schema-kinds.js";

/**
 * The judge-evidence kinds (ADR 0195): each names the PR in `number`, the reason in `label` and the
 * head here. An evidence.verdict is the advisor's verdict on a would-refuse, read by the poller from
 * its decision comment (#2406): `label` is real or false, and the head is the one its question names.
 */
const EVIDENCE_KINDS: readonly Kind[] = [
  "evidence.would-refuse",
  "evidence.would-pass-missing",
  "evidence.verdict",
];

/** The head commit a judge-evidence event was judged at. */
export interface EvidenceOrigin {
  head: string;
}

/** The head is required on the judge-evidence kinds and refused on every other. */
export const EVIDENCE_RULES = [
  {
    field: "head",
    check: (v: unknown) => typeof v === "string" && /^[0-9a-f]{7,40}$/.test(v),
    hint: "must be a commit SHA of 7 to 40 lowercase hex digits",
    kinds: EVIDENCE_KINDS,
  },
] as const;
