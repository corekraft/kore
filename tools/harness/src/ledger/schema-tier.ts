import type { Kind } from "./schema.js";

const LAUNCH_KINDS: readonly Kind[] = ["session.launch"];

export const TIER_SOURCES = ["definition", "escalation", "override"] as const;
export type TierSource = (typeof TIER_SOURCES)[number];

const REASON = /^[^\p{Cc}]{1,100}$/u;

export const TIER_RULES = [
  {
    field: "tierSource",
    check: (v: unknown) => TIER_SOURCES.includes(v as TierSource),
    hint: `must be one of ${TIER_SOURCES.join(", ")}`,
    kinds: LAUNCH_KINDS,
    optional: true,
  },
  {
    field: "tierReason",
    check: (v: unknown) => typeof v === "string" && REASON.test(v),
    hint: "must be 1-100 characters with no control characters",
    kinds: LAUNCH_KINDS,
    optional: true,
  },
] as const;

export interface TierOrigin {
  tierSource: TierSource;
  tierReason?: string;
}

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

export const EFFORT_RULES = [
  {
    field: "effort",
    check: (v: unknown) => EFFORTS.includes(v as Effort),
    hint: `must be one of ${EFFORTS.join(", ")}`,
    kinds: LAUNCH_KINDS,
    optional: true,
  },
] as const;
