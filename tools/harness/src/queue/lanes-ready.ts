/**
 * The ready items of one lane (plan 18 Step 3): open issues the lane places, with no
 * assignee and no open dependency, in bd priority order, then unblock count, then age.
 * Pure: the caller reads GitHub and bd and passes the issues, the edges and bd's
 * priorities in, so nothing here reads or writes anything. bd priorities are read,
 * never rewritten.
 */
import { laneOf } from "../lanes/index.js";
import type { GraphEdge, IssueInput } from "../plan/index.js";
import { unblockOf } from "./unblock.js";

/** The priority of an issue with no bd item: the default lanes sync gives an item it creates. */
const DEFAULT_PRIORITY = 2;

export interface LanesReadyInput {
  /** The open and closed issues, as the graph reader returned them. */
  readonly issues: readonly IssueInput[];
  /** Every blocked-by edge of those issues, as the work graph built them. */
  readonly edges: readonly GraphEdge[];
  /** bd's priority by issue number; an issue not listed takes the default. */
  readonly priorities: ReadonlyMap<number, number>;
}

export interface ReadyItem {
  readonly number: number;
  /** bd's priority, lower first. */
  readonly priority: number;
  /** The open items that transitively wait on this one, from the unblock counter. */
  readonly unblocks: number;
  /** When GitHub created the issue, when the caller read it. */
  readonly createdAt?: string;
}

/** An item waits while one of its dependency blockers is open; a hot-file link is not a dependency. */
const waitsOn = (
  number: number,
  edges: readonly GraphEdge[],
  open: ReadonlySet<number>,
): boolean =>
  edges.some(
    (edge) =>
      edge.blocked === number && !edge.hotFile && open.has(edge.blocker),
  );

/** An issue gh reports with no assignee, or does not report one, is unassigned. */
const isUnassigned = (issue: IssueInput): boolean =>
  (issue.assignees ?? []).length === 0;

/** Oldest first; an item with no creation time sorts after the ones that have one. */
function compareAge(a: string | undefined, b: string | undefined): number {
  if (a === b) {
    return 0;
  }
  if (a === undefined) {
    return 1;
  }
  if (b === undefined) {
    return -1;
  }
  return a < b ? -1 : 1;
}

/** bd priority, then unblock count (most first), then age, then issue number. */
function compareItems(a: ReadyItem, b: ReadyItem): number {
  return (
    a.priority - b.priority ||
    b.unblocks - a.unblocks ||
    compareAge(a.createdAt, b.createdAt) ||
    a.number - b.number
  );
}

/** The ready items of the lane, in queue order. */
export function lanesReady(lane: string, input: LanesReadyInput): ReadyItem[] {
  const open = new Set(
    input.issues
      .filter((issue) => issue.state === "open")
      .map((issue) => issue.number),
  );
  return input.issues
    .filter(
      (issue) =>
        open.has(issue.number) &&
        laneOf(issue.number, issue.labels) === lane &&
        isUnassigned(issue) &&
        !waitsOn(issue.number, input.edges, open),
    )
    .map((issue) => ({
      number: issue.number,
      priority: input.priorities.get(issue.number) ?? DEFAULT_PRIORITY,
      unblocks: unblockOf(issue.number, { edges: input.edges, open }).dependents
        .size,
      ...(issue.createdAt === undefined ? {} : { createdAt: issue.createdAt }),
    }))
    .sort(compareItems);
}
