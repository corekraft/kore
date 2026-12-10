import { isBranchReview } from "./schema-review.js";
import {
  PAYLOAD_RULES,
  type EvidenceOrigin,
  type RolloutOrigin,
  type WorktreePrunedOrigin,
} from "./schema-payload.js";
import {
  DECISION_BRIEF_RULES,
  DECISION_ROUTE_RULES,
  KINDS,
  LABEL_KINDS,
  LINK_RULES,
  NUMBER_KINDS,
  POLLER_KINDS,
  COMPACTION_RULES,
  SPLIT_RULES,
  TERMINAL_RULES,
  WRITER_KINDS,
  type CompactionOrigin,
  type DecisionBriefOrigin,
  type DecisionRouteOrigin,
  type Kind,
  type SplitOrigin,
  type TerminalOrigin,
} from "./schema-kinds.js";
import { BACKGROUND_RULES, RESULT_RULES } from "./schema-result.js";
import { SENDER_RULES, type HandoverReason } from "./schema-sender.js";
import { REVIEW_RULES } from "./schema-review.js";
import { SEND_BACK_RULES, type SendBackCategory } from "./schema-send-back.js";
import { EFFORT_RULES, TIER_RULES, type TierOrigin } from "./schema-tier.js";
import { MERGED_RULES, isTimestamp, type MergedOrigin } from "./schema-time.js";

export { isTimestamp };

export const SOURCES = ["claude", "herdr", "github", "terminal"] as const;
export type Source = (typeof SOURCES)[number];

export { KINDS, POLLER_KINDS, type Kind };

export const OUTCOMES = ["success", "failure"] as const;
export type Outcome = (typeof OUTCOMES)[number];

const TOOL_KINDS: readonly Kind[] = ["tool.start", "tool.end"];

const RUN_KINDS: readonly Kind[] = ["tool.end", "ci.main", "ci.nightly"];

const LAUNCH_KINDS: readonly Kind[] = ["session.launch"];
const TOKEN_KINDS: readonly Kind[] = ["token.usage"];

export const SCHEMA_VERSION = 1;

export interface EventInput
  extends
    Partial<TierOrigin>,
    Partial<MergedOrigin>,
    Partial<DecisionRouteOrigin>,
    Partial<DecisionBriefOrigin>,
    Partial<SplitOrigin>,
    Partial<CompactionOrigin>,
    Partial<TerminalOrigin>,
    Partial<RolloutOrigin>,
    Partial<WorktreePrunedOrigin>,
    Partial<EvidenceOrigin> {
  id?: string;
  source: Source;
  kind: Kind;
  occurredAt: string;
  session?: string;
  pane?: string;
  agent?: string;
  idea?: string;
  stage?: string;
  tool?: string;
  outcome?: Outcome;
  label?: string;
  number?: number;
  tokens?: number;
  category?: SendBackCategory;
  findings?: number;
  rules?: string;
  role?: string;
  tier?: string;
  effort?: string;
  senderRole?: string;
  senderName?: string;
  handover?: HandoverReason;
  load?: number;
  memory?: number;
  swap?: number;
  sessions?: number;
  platform?: boolean;
  result?: "done" | "blocked";
  background?: true;
}

export interface LedgerEvent extends EventInput {
  schema: typeof SCHEMA_VERSION;
  id: string;
  recordedAt: string;
}

export type ParseResult =
  | { ok: true; event: EventInput | LedgerEvent }
  | { ok: false; field: string; message: string };

export type ParseMode = "input" | "stored";

const NAME = /^[\w.:/#@-]{1,128}$/;
const TOOL = /^[\w.:-]{1,100}$/;
const LABEL = /^[^\p{Cc}]{1,100}$/u;
const NAME_HINT = "must be 1-128 letters, digits or . _ : / # @ -";
const TIME_HINT =
  "must be an ISO 8601 UTC time such as 2026-01-02T03:04:05.000Z";

type Raw = Record<string, unknown>;
type Failure = Extract<ParseResult, { ok: false }>;

const ALLOWED = new Set<string>([
  "schema",
  "id",
  "source",
  "kind",
  "occurredAt",
  "recordedAt",
  "session",
  "pane",
  "agent",
  "idea",
  "stage",
  "tool",
  "outcome",
  "label",
  "number",
  "tokens",
  "role",
  "tier",
  ...TIER_RULES.map((rule) => rule.field),
  ...EFFORT_RULES.map((rule) => rule.field),
  ...[...SEND_BACK_RULES, ...REVIEW_RULES].map((rule) => rule.field),
  ...SENDER_RULES.map((rule) => rule.field),
  ...MERGED_RULES.map((rule) => rule.field),
  ...RESULT_RULES.map((rule) => rule.field),
  ...BACKGROUND_RULES.map((rule) => rule.field),
  ...[...DECISION_ROUTE_RULES, ...DECISION_BRIEF_RULES].map(
    (rule) => rule.field,
  ),
  ...SPLIT_RULES.map((rule) => rule.field),
  ...COMPACTION_RULES.map((rule) => rule.field),
  ...TERMINAL_RULES.map((rule) => rule.field),
  ...PAYLOAD_RULES.map((rule) => rule.field),
  "background",
]);

export function isName(value: unknown): value is string {
  return typeof value === "string" && NAME.test(value);
}

function bad(field: string, problem: string): Failure {
  return {
    ok: false,
    field,
    message: `Invalid event: field "${field}" ${problem}.`,
  };
}

const isText = (pattern: RegExp) => (value: unknown) =>
  typeof value === "string" && pattern.test(value);

interface Rule {
  field: string;
  check(value: unknown): boolean;
  hint: string;
  kinds?: readonly Kind[];
  optional?: boolean;
  omittableOn?: readonly Kind[];
  requiredOn?: readonly Kind[];
  omittableWhen?: (raw: Raw) => boolean;
}

const RULES: readonly Rule[] = [
  { field: "id", check: isText(NAME), hint: NAME_HINT },
  { field: "session", check: isText(NAME), hint: NAME_HINT },
  { field: "pane", check: isText(NAME), hint: NAME_HINT },
  { field: "agent", check: isText(NAME), hint: NAME_HINT },
  { field: "idea", check: isText(NAME), hint: NAME_HINT },
  { field: "stage", check: isText(NAME), hint: NAME_HINT },
  {
    field: "tool",
    check: isText(TOOL),
    hint: "must be a tool name of letters, digits or . _ : -",
    kinds: TOOL_KINDS,
  },
  {
    field: "outcome",
    check: (v) => OUTCOMES.includes(v as Outcome),
    hint: `must be one of ${OUTCOMES.join(", ")}`,
    kinds: RUN_KINDS,
  },
  {
    field: "label",
    check: isText(LABEL),
    hint: "must be 1-100 characters with no control characters",
    kinds: LABEL_KINDS,
    omittableOn: ["spawn.unstamped", "session.send"],
  },
  {
    field: "number",
    check: (v) => Number.isSafeInteger(v) && (v as number) >= 1,
    hint: "must be a positive integer",
    kinds: NUMBER_KINDS,
    omittableOn: ["decision.made", "decision.routed", "guard.audit"],
    omittableWhen: isBranchReview,
  },
  {
    field: "tokens",
    check: (v) => Number.isSafeInteger(v) && (v as number) >= 1,
    hint: "must be a positive integer",
    kinds: TOKEN_KINDS,
  },
  {
    field: "role",
    check: isText(NAME),
    hint: NAME_HINT,
    kinds: [...LAUNCH_KINDS, "spawn.unstamped", "github.call", ...WRITER_KINDS],
    omittableOn: ["github.call"],
  },
  { field: "tier", check: isText(NAME), hint: NAME_HINT, kinds: LAUNCH_KINDS },
  ...LINK_RULES,
  ...TIER_RULES,
  ...EFFORT_RULES,
  ...BACKGROUND_RULES,
  ...SEND_BACK_RULES,
  ...REVIEW_RULES,
  ...SENDER_RULES,
  ...MERGED_RULES,
  ...RESULT_RULES,
  ...PAYLOAD_RULES,
  ...DECISION_ROUTE_RULES,
  ...DECISION_BRIEF_RULES,
  ...SPLIT_RULES,
  ...COMPACTION_RULES,
  ...TERMINAL_RULES,
];

function checkShape(input: unknown, mode: ParseMode): Failure | undefined {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return bad("event", "must be a JSON object");
  }
  const raw = input as Raw;
  for (const key of Object.keys(raw)) {
    if (!ALLOWED.has(key) && raw[key] !== undefined) {
      return bad(key, "is not a ledger field and is never stored");
    }
  }
  if (mode === "input") {
    for (const field of ["recordedAt", "schema"]) {
      if (raw[field] !== undefined) {
        return bad(field, "is set by the ledger, not the caller");
      }
    }
  }
  return undefined;
}

function checkCore(raw: Raw, mode: ParseMode): Failure | undefined {
  if (mode === "stored" && raw["schema"] !== SCHEMA_VERSION) {
    return bad("schema", `must be ${SCHEMA_VERSION}`);
  }
  if (!SOURCES.includes(raw["source"] as Source)) {
    return bad("source", `must be one of ${SOURCES.join(", ")}`);
  }
  if (!KINDS.includes(raw["kind"] as Kind)) {
    return bad("kind", `must be one of ${KINDS.join(", ")}`);
  }
  const times =
    mode === "stored" ? ["occurredAt", "recordedAt"] : ["occurredAt"];
  for (const field of times) {
    const value = raw[field];
    if (typeof value !== "string" || !isTimestamp(value)) {
      return bad(field, TIME_HINT);
    }
  }
  return undefined;
}

function checkRule(rule: Rule, raw: Raw, mode: ParseMode): Failure | undefined {
  const value = raw[rule.field];
  const kind = raw["kind"] as Kind;
  const applies = rule.kinds === undefined || rule.kinds.includes(kind);
  if (value === undefined) {
    const needed =
      (rule.kinds !== undefined &&
        applies &&
        rule.optional !== true &&
        !(rule.omittableOn?.includes(kind) || rule.omittableWhen?.(raw))) ||
      rule.requiredOn?.includes(kind) === true ||
      (rule.field === "id" && mode === "stored");
    return needed
      ? bad(rule.field, `is required on ${kind} events`)
      : undefined;
  }
  if (!applies) {
    return bad(
      rule.field,
      `is only allowed on ${rule.kinds?.join(" and ")} events`,
    );
  }
  return rule.check(value) ? undefined : bad(rule.field, rule.hint);
}

export function parseEvent(input: unknown, mode: ParseMode): ParseResult {
  const failure =
    checkShape(input, mode) ??
    checkCore(input as Raw, mode) ??
    RULES.map((rule) => checkRule(rule, input as Raw, mode)).find(Boolean);
  if (failure !== undefined) {
    return failure;
  }
  const event = Object.fromEntries(
    Object.entries(input as Raw).filter(([, value]) => value !== undefined),
  );
  return { ok: true, event: event as unknown as EventInput };
}
