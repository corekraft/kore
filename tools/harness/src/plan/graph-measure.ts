/**
 * The trial measurement (plan 18 Step 3, ADR 0192): the three numbers the backup trial is judged on,
 * read from a work graph. Chain depth is the critical path's ticket count; parallel items are the
 * open, unblocked, unassigned contracts and implementations; live gates are the live-proof and
 * owner-action tickets the critical path passes through. The trial passes when it meets two of its
 * three targets. Pure: the caller builds the graph and passes the issues in, so nothing here reads
 * GitHub or writes anything.
 */
import { criticalPathOf } from "./graph-rules/index.js";
import type { GraphNode, IssueInput, WorkGraph } from "./graph.js";

/** The record --baseline cannot read: the message says what to write and pass instead. */
export class GraphMeasureError extends Error {}

export interface GraphMeasure {
  /** The critical path's ticket count; null while the open tickets hold a loop, so no path exists. */
  readonly depth: number | null;
  /** How many parallel items there are. */
  readonly parallel: number;
  /** How many live gates the critical path passes through. */
  readonly liveGates: number;
  /** The critical path's tickets in order; empty when no path exists. */
  readonly criticalPath: readonly number[];
  /** The parallel items, in ascending order. */
  readonly parallelItems: readonly number[];
  /** The live gates on the critical path, in path order. */
  readonly liveGateItems: readonly number[];
}

export type TargetName = "depth" | "parallel" | "liveGates";
export type Direction = "atMost" | "atLeast";

export interface GateTarget {
  readonly name: TargetName;
  readonly direction: Direction;
  readonly target: number;
  /** The measured number; null for depth when no critical path exists, which meets nothing. */
  readonly actual: number | null;
  readonly met: boolean;
}

export interface TrialGate {
  readonly targets: readonly GateTarget[];
  readonly metCount: number;
  /** The trial passes when at least two targets are met. */
  readonly passed: boolean;
}

/** One number's before, after and change; the change is null when either side has no number. */
export interface MeasureChange {
  readonly before: number | null;
  readonly after: number | null;
  readonly change: number | null;
}

export interface MeasureComparison {
  readonly depth: MeasureChange;
  readonly parallel: MeasureChange;
  readonly liveGates: MeasureChange;
}

/** The trial's targets (plan 18 Step 3): depth 5 to 3 or less, about 10 parallel items (8 or more), live gates 3 to 2 or less. */
const TARGETS: readonly {
  readonly name: TargetName;
  readonly direction: Direction;
  readonly target: number;
}[] = [
  { name: "depth", direction: "atMost", target: 3 },
  { name: "parallel", direction: "atLeast", target: 8 },
  { name: "liveGates", direction: "atMost", target: 2 },
];

/** How many targets the trial must meet to pass. */
const REQUIRED = 2;

const RECORD_HELP =
  "The baseline file is not a graph-check --measure record. Write one with plan graph-check <feature> --measure --json, then pass that file to --baseline.";

const CONTRACT_OR_IMPL: ReadonlySet<string> = new Set(["contract", "impl"]);

export function measureOf(
  graph: WorkGraph,
  issues: readonly IssueInput[],
): GraphMeasure {
  const path = criticalPathOf(graph);
  const criticalPath = path?.tickets ?? [];
  const parallelItems = parallelItemsOf(graph, issues);
  const liveGateItems = criticalPath.filter((number) =>
    isLiveGate(graph.nodes.get(number)),
  );
  return {
    depth: path === undefined ? null : path.tickets.length,
    parallel: parallelItems.length,
    liveGates: liveGateItems.length,
    criticalPath: [...criticalPath],
    parallelItems,
    liveGateItems,
  };
}

/** The trial's 2-of-3 gate over one measurement: each target met or not, and whether two are. */
export function gateOf(measure: GraphMeasure): TrialGate {
  const actuals: Record<TargetName, number | null> = {
    depth: measure.depth,
    parallel: measure.parallel,
    liveGates: measure.liveGates,
  };
  const targets = TARGETS.map(({ name, direction, target }) => {
    const actual = actuals[name];
    const met =
      actual !== null &&
      (direction === "atMost" ? actual <= target : actual >= target);
    return { name, direction, target, actual, met };
  });
  const metCount = targets.filter((target) => target.met).length;
  return { targets, metCount, passed: metCount >= REQUIRED };
}

/** Each number's before, after and change, for --baseline. */
export function compareMeasures(
  before: GraphMeasure,
  after: GraphMeasure,
): MeasureComparison {
  return {
    depth: changeOf(before.depth, after.depth),
    parallel: changeOf(before.parallel, after.parallel),
    liveGates: changeOf(before.liveGates, after.liveGates),
  };
}

/**
 * The measure a `--measure --json` record holds, read back for --baseline. Only a whole, non-negative
 * count (or a null depth) and the three lists pass; anything else is refused with the command that
 * writes a record.
 */
export function parseMeasureRecord(text: string): GraphMeasure {
  const measure = fieldsOf(recordOf(text)?.["measure"]);
  const refuse = () => new GraphMeasureError(RECORD_HELP);
  if (measure === undefined) {
    throw refuse();
  }
  const depth = measure["depth"] === null ? null : countOf(measure["depth"]);
  const parallel = countOf(measure["parallel"]);
  const liveGates = countOf(measure["liveGates"]);
  const criticalPath = listOf(measure["criticalPath"]);
  const parallelItems = listOf(measure["parallelItems"]);
  const liveGateItems = listOf(measure["liveGateItems"]);
  if (
    depth === undefined ||
    parallel === undefined ||
    liveGates === undefined ||
    criticalPath === undefined ||
    parallelItems === undefined ||
    liveGateItems === undefined
  ) {
    throw refuse();
  }
  return {
    depth,
    parallel,
    liveGates,
    criticalPath,
    parallelItems,
    liveGateItems,
  };
}

/** A live gate is a live-proof ticket or an owner action (the `ready-for-human` label). */
function isLiveGate(node: GraphNode | undefined): boolean {
  return (
    node !== undefined && (node.shape === "live-proof" || node.ownerAction)
  );
}

/**
 * The open contracts and implementations with no assignee and no open dependency. A hot-file link is
 * not a dependency, so it never holds an item back (the unblock counter's rule, #2373).
 */
function parallelItemsOf(
  graph: WorkGraph,
  issues: readonly IssueInput[],
): number[] {
  const assigned = new Set(
    issues
      .filter((issue) => (issue.assignees ?? []).length > 0)
      .map((issue) => issue.number),
  );
  const open = new Set(
    [...graph.nodes.values()]
      .filter((node) => node.state === "open")
      .map((node) => node.number),
  );
  const waiting = new Set(
    graph.edges
      .filter(
        (edge) =>
          !edge.hotFile && open.has(edge.blocker) && open.has(edge.blocked),
      )
      .map((edge) => edge.blocked),
  );
  return [...graph.nodes.values()]
    .filter(
      (node) =>
        node.state === "open" &&
        node.shape !== undefined &&
        CONTRACT_OR_IMPL.has(node.shape) &&
        !assigned.has(node.number) &&
        !waiting.has(node.number),
    )
    .map((node) => node.number)
    .sort((a, b) => a - b);
}

function changeOf(before: number | null, after: number | null): MeasureChange {
  return {
    before,
    after,
    change: before === null || after === null ? null : after - before,
  };
}

const fieldsOf = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

function recordOf(text: string): Record<string, unknown> | undefined {
  try {
    return fieldsOf(JSON.parse(text));
  } catch {
    return undefined;
  }
}

const countOf = (value: unknown): number | undefined =>
  Number.isInteger(value) && (value as number) >= 0
    ? (value as number)
    : undefined;

function listOf(value: unknown): number[] | undefined {
  return Array.isArray(value) &&
    value.every((item) => countOf(item) !== undefined)
    ? (value as number[])
    : undefined;
}
