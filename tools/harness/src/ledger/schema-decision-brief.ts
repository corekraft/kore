import type { Kind } from "./schema-kinds.js";

/** The kinds a brief or a verdict writes: each names the session and model that wrote it (ADR 0191). */
export const WRITER_KINDS: readonly Kind[] = [
  "decision.brief-posted",
  "decision.verdict",
];

/** The kinds a verdict writes: the door the challenger gave the brief. */
const VERDICT_KINDS: readonly Kind[] = ["decision.verdict"];

/** The kinds the check writes: its door beside the challenger's. */
const ROUTE_CHECK_KINDS: readonly Kind[] = ["decision.route-checked"];

/** The kinds a default writes: the audit flag says whether it only would have closed the decision. */
const DEFAULT_KINDS: readonly Kind[] = ["decision.defaulted"];

/** The kinds a supersession writes: the earlier decision's issue, which the new brief replaces (#2777). */
const SUPERSEDED_KINDS: readonly Kind[] = ["decision.superseded"];

/** A two-way door takes its default on silence; a one-way door never does (ADR 0191). */
export const DECISION_DOORS = ["two-way", "one-way"] as const;
export type DecisionDoor = (typeof DECISION_DOORS)[number];

const MODEL = /^[a-z0-9][a-z0-9._-]{0,99}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const DOOR_HINT = `must be one of ${DECISION_DOORS.join(", ")}`;
const BOOLEAN_HINT = "must be true or false";

/** The kinds that name the brief digest a verdict was given on: the verdict and its route check (#2254). */
const DIGEST_KINDS: readonly Kind[] = [...VERDICT_KINDS, ...ROUTE_CHECK_KINDS];

const isDoor = (value: unknown): value is DecisionDoor =>
  DECISION_DOORS.some((door) => door === value);
const isFlag = (value: unknown) => typeof value === "boolean";
/** A positive issue number: the earlier decision a supersession names (#2777). */
const isIssueNumber = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
const isDigest = (value: unknown) =>
  typeof value === "string" && DIGEST.test(value);

/**
 * The fields the decision brief events carry. A brief and a verdict name the model that wrote
 * them, so a verdict from the author's model is detectable; no text of a brief or verdict is kept.
 */
const FIELD_RULES = [
  {
    field: "writerModel",
    check: (v: unknown) => typeof v === "string" && MODEL.test(v),
    hint: "must be a model name such as claude-haiku-5-5",
    kinds: WRITER_KINDS,
  },
  {
    field: "door",
    check: isDoor,
    hint: DOOR_HINT,
    kinds: VERDICT_KINDS,
  },
  {
    field: "escalates",
    check: isFlag,
    hint: BOOLEAN_HINT,
    kinds: VERDICT_KINDS,
  },
  {
    field: "outsideProduct",
    check: isFlag,
    hint: BOOLEAN_HINT,
    kinds: VERDICT_KINDS,
  },
  {
    field: "checkDoor",
    check: isDoor,
    hint: DOOR_HINT,
    kinds: ROUTE_CHECK_KINDS,
  },
  {
    field: "challengerDoor",
    check: isDoor,
    hint: DOOR_HINT,
    kinds: ROUTE_CHECK_KINDS,
  },
  {
    field: "digest",
    check: isDigest,
    hint: "must be the brief's SHA-256 digest: 64 lowercase hex digits",
    kinds: DIGEST_KINDS,
    // A verdict from before it carried its digest still reads; a route check and a new verdict always name one.
    omittableOn: VERDICT_KINDS,
  },
  {
    field: "wouldDefault",
    check: isFlag,
    hint: BOOLEAN_HINT,
    kinds: DEFAULT_KINDS,
  },
  {
    field: "supersedes",
    check: isIssueNumber,
    hint: "must be the earlier decision's issue number, a positive integer",
    kinds: SUPERSEDED_KINDS,
  },
] as const;

/**
 * The session that wrote a brief or verdict is required on those kinds, as its marker names it; a route
 * check names the challenger whose verdict it routed, so a rerun finds it by that session (#2254).
 * The check is `() => true` because the generic name rule already checks a session that is present.
 */
export const DECISION_BRIEF_SESSION_RULE = {
  field: "session",
  check: () => true,
  hint: "must name the writer's session",
  requiredOn: [...WRITER_KINDS, ...ROUTE_CHECK_KINDS],
} as const;

/** Every field the decision brief events carry, with the writer's session required on the writer kinds. */
export const DECISION_BRIEF_RULES = [
  ...FIELD_RULES,
  DECISION_BRIEF_SESSION_RULE,
] as const;

/** The fields a decision brief event carries, as EventInput extends them. */
export interface DecisionBriefOrigin {
  /** decision.brief-posted and decision.verdict: the model that wrote it (not token.split's model). */
  writerModel: string;
  /** decision.verdict: the door the challenger gave the brief. */
  door: DecisionDoor;
  /** decision.verdict: whether the challenger escalated the decision. */
  escalates: boolean;
  /** decision.verdict: whether the challenger was outside the product. */
  outsideProduct: boolean;
  /** decision.route-checked: the door the deterministic check gave. */
  checkDoor: DecisionDoor;
  /** decision.route-checked: the door the challenger gave. */
  challengerDoor: DecisionDoor;
  /** decision.verdict and decision.route-checked: the SHA-256 digest of the brief the verdict was given on. */
  digest: string;
  /** decision.defaulted: true when the default only would have closed the decision (audit mode). */
  wouldDefault: boolean;
  /** decision.superseded: the earlier decision's issue number, which the new brief supersedes. */
  supersedes: number;
}
