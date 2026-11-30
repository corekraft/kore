// The flow constraint (plan 18, step 1): the four waits side by side, each resolved and still open, the row the flow waits on most, the WIP per stage against its flow limit, and the send-back share and host load. Pure: the events, the pull requests, the flags, the proofs, the scope, the cost settings and the as-of time come in; nothing is read from the ledger, GitHub, the flag files or the clock.
import type { LedgerEvent } from "../ledger/index.js";
import {
  constraintSharesOf,
  type ConstraintShares,
  type ShareCost,
} from "./constraint-shares.js";
import {
  flowLimitsOf,
  wipGroupsOf,
  type FlagFacts,
  type FlowLimits,
  type PullRequestFacts,
  type WipGroups,
} from "./flow-limits.js";
import type { Span } from "./intervals.js";
import { ownerDecisionWaits } from "./owner-decision-wait.js";
import { prWaitOf, type PrWait, type PrWaitPull } from "./pr-wait.js";
import { proofActivationWaits, type ProofStart } from "./proof-activation.js";
import { slotWaits } from "./slot-wait.js";

export type WaitName =
  "owner-decision" | "slot" | "pr-wait" | "proof-activation";

/** One wait as printed: its resolved and still-open spans, and the seconds of each. */
export interface WaitRow {
  wait: WaitName;
  /** Set on a proof-activation row: the environment its proofs were recorded for. */
  environment?: string;
  resolved: Span[];
  open: Span[];
  resolvedSeconds: number;
  openSeconds: number;
  totalSeconds: number;
}

export interface Constraint {
  asOf: Date;
  /** The span read: from --since, or the earliest recorded time, to --until or as-of. */
  window: Span;
  /** The owner decision wait, the slot wait, the PR wait, then one proof-activation row per environment. */
  rows: WaitRow[];
  /** The row with the most waited seconds, the earlier row on a tie; null when no row waited. */
  largest: WaitRow | null;
  /** The WIP per stage against its flow limit, as of the as-of time (plan 18, Flow limits). */
  limits: FlowLimits;
  /** The open pull requests per product, and per shape stage of ADR 0192, as of the as-of time (plan 18, Flow limits; #2171). */
  wip: WipGroups;
  /** The send-backs per merged change over the window (plan 18, send-back share). */
  sendBacksPerMergedChange: ConstraintShares["sendBacksPerMergedChange"];
  /** The load by live-session count over the window, against the trailing days (plan 18, host load). */
  hostPressure: ConstraintShares["hostPressure"];
  /** The hours from opening to merge, and the open pull requests by age, as of the window's end (plan 18, PR wait). */
  prWait: PrWait;
}

export interface ConstraintInput {
  events: LedgerEvent[];
  proofs: ProofStart[];
  /** The pull requests the flow limits count: the open ones, and those closed since. */
  pulls: PullRequestFacts[];
  /** The manifest flags, each with whether an environment turns it on. */
  flags: FlagFacts[];
  asOf: Date;
  since?: Date;
  until?: Date;
  /** The cost settings the send-back share reads its minimum merged changes from; the defaults when absent. */
  cost?: ShareCost;
  /** The merged and open pull requests the PR wait reads; none when absent. */
  prs?: PrWaitPull[];
}

const sumOf = (spans: Span[]): number =>
  spans.reduce((total, [from, to]) => total + (to - from), 0);

/** Each span cut to start no earlier than the window; a span that ends before it is dropped. */
function startingWithin(window: Span, spans: Span[]): Span[] {
  return spans
    .map(([from, to]): Span => [Math.max(from, window[0]), to])
    .filter(([from, to]) => to > from);
}

/** The window: from --since, or the earliest recorded time, to --until or as-of, whichever is first. */
export function constraintWindowOf({
  events,
  proofs,
  asOf,
  since,
  until,
}: Pick<
  ConstraintInput,
  "events" | "proofs" | "asOf" | "since" | "until"
>): Span {
  const end = Math.min(until?.getTime() ?? asOf.getTime(), asOf.getTime());
  // A reduce, not Math.min over a spread: a real ledger holds more events than a call can take as arguments.
  const earliest = [
    ...events.map((event) => Date.parse(event.occurredAt)),
    ...proofs.map((proof) => proof.at.getTime()),
  ].reduce((min, time) => Math.min(min, time), Number.POSITIVE_INFINITY);
  const start =
    since?.getTime() ?? (Number.isFinite(earliest) ? earliest : asOf.getTime());
  return [start, Math.max(start, end)];
}

function rowOf(
  wait: WaitName,
  resolved: Span[],
  open: Span[],
  environment?: string,
): WaitRow {
  const resolvedSeconds = sumOf(resolved) / 1000;
  const openSeconds = sumOf(open) / 1000;
  return {
    wait,
    ...(environment === undefined ? {} : { environment }),
    resolved,
    open,
    resolvedSeconds,
    openSeconds,
    totalSeconds: resolvedSeconds + openSeconds,
  };
}

/** The largest row by total seconds; the earlier row wins a tie, and none wins when nothing waited. */
function largestOf(rows: WaitRow[]): WaitRow | null {
  return rows.reduce<WaitRow | null>(
    (best, row) =>
      row.totalSeconds > 0 &&
      (best === null || row.totalSeconds > best.totalSeconds)
        ? row
        : best,
    null,
  );
}

/** The four waits over one scope, each span clipped to the window, and the row the flow waits on most. */
export function constraintOf(input: ConstraintInput): Constraint {
  const { events, proofs, pulls, flags, asOf, cost, prs = [] } = input;
  const window = constraintWindowOf(input);
  // Every wait reads up to the window's end, so a span still open there runs to it, never past.
  const readTo = new Date(window[1]);
  const owner = ownerDecisionWaits(events, window, readTo);
  const slot = slotWaits(events, readTo);
  const proof = proofActivationWaits(proofs, events, window, readTo);
  const pr = prWaitOf(prs, window, asOf);
  const rows = [
    rowOf(
      "owner-decision",
      startingWithin(window, owner.resolved),
      startingWithin(window, owner.open),
    ),
    rowOf(
      "slot",
      startingWithin(window, slot.resolved),
      startingWithin(window, slot.open),
    ),
    rowOf("pr-wait", pr.resolved, pr.open),
    ...proof.environments.map((group) =>
      rowOf(
        "proof-activation",
        startingWithin(window, group.resolved),
        startingWithin(window, group.open),
        group.environment,
      ),
    ),
  ];
  const limits = flowLimitsOf({ asOf, pulls, flags, proofs });
  const wip = wipGroupsOf({ asOf, pulls });
  const shares = constraintSharesOf(events, window, asOf, cost);
  return {
    asOf,
    window,
    rows,
    largest: largestOf(rows),
    limits,
    wip,
    ...shares,
    prWait: pr,
  };
}
