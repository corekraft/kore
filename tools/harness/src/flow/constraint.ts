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

export interface WaitRow {
  wait: WaitName;
  environment?: string;
  resolved: Span[];
  open: Span[];
  resolvedSeconds: number;
  openSeconds: number;
  totalSeconds: number;
}

export interface Constraint {
  asOf: Date;
  window: Span;
  rows: WaitRow[];
  largest: WaitRow | null;
  limits: FlowLimits;
  wip: WipGroups;
  sendBacksPerMergedChange: ConstraintShares["sendBacksPerMergedChange"];
  hostPressure: ConstraintShares["hostPressure"];
  prWait: PrWait;
}

export interface ConstraintInput {
  events: LedgerEvent[];
  proofs: ProofStart[];
  pulls: PullRequestFacts[];
  flags: FlagFacts[];
  asOf: Date;
  since?: Date;
  until?: Date;
  cost?: ShareCost;
  prs?: PrWaitPull[];
}

const sumOf = (spans: Span[]): number =>
  spans.reduce((total, [from, to]) => total + (to - from), 0);

function startingWithin(window: Span, spans: Span[]): Span[] {
  return spans
    .map(([from, to]): Span => [Math.max(from, window[0]), to])
    .filter(([from, to]) => to > from);
}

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

export function constraintOf(input: ConstraintInput): Constraint {
  const { events, proofs, pulls, flags, asOf, cost, prs = [] } = input;
  const window = constraintWindowOf(input);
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
