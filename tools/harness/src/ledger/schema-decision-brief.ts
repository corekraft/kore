import type { Kind } from "./schema-kinds.js";

export const WRITER_KINDS: readonly Kind[] = [
  "decision.brief-posted",
  "decision.verdict",
];

const VERDICT_KINDS: readonly Kind[] = ["decision.verdict"];

const ROUTE_CHECK_KINDS: readonly Kind[] = ["decision.route-checked"];

const DEFAULT_KINDS: readonly Kind[] = ["decision.defaulted"];

const SUPERSEDED_KINDS: readonly Kind[] = ["decision.superseded"];

export const DECISION_DOORS = ["two-way", "one-way"] as const;
export type DecisionDoor = (typeof DECISION_DOORS)[number];

const MODEL = /^[a-z0-9][a-z0-9._-]{0,99}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const DOOR_HINT = `must be one of ${DECISION_DOORS.join(", ")}`;
const BOOLEAN_HINT = "must be true or false";

const DIGEST_KINDS: readonly Kind[] = [...VERDICT_KINDS, ...ROUTE_CHECK_KINDS];

const isDoor = (value: unknown): value is DecisionDoor =>
  DECISION_DOORS.some((door) => door === value);
const isFlag = (value: unknown) => typeof value === "boolean";
const isIssueNumber = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
const isDigest = (value: unknown) =>
  typeof value === "string" && DIGEST.test(value);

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

export const DECISION_BRIEF_SESSION_RULE = {
  field: "session",
  check: () => true,
  hint: "must name the writer's session",
  requiredOn: [...WRITER_KINDS, ...ROUTE_CHECK_KINDS],
} as const;

export const DECISION_BRIEF_RULES = [
  ...FIELD_RULES,
  DECISION_BRIEF_SESSION_RULE,
] as const;

export interface DecisionBriefOrigin {
  writerModel: string;
  door: DecisionDoor;
  escalates: boolean;
  outsideProduct: boolean;
  checkDoor: DecisionDoor;
  challengerDoor: DecisionDoor;
  digest: string;
  wouldDefault: boolean;
  supersedes: number;
}
