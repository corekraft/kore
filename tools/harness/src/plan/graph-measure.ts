import { criticalPathOf } from "./graph-rules/index.js";
import type { GraphNode, IssueInput, WorkGraph } from "./graph.js";

export class GraphMeasureError extends Error {}

export interface GraphMeasure {
  readonly depth: number | null;
  readonly parallel: number;
  readonly liveGates: number;
  readonly criticalPath: readonly number[];
  readonly parallelItems: readonly number[];
  readonly liveGateItems: readonly number[];
}

export type TargetName = "depth" | "parallel" | "liveGates";
export type Direction = "atMost" | "atLeast";

export interface GateTarget {
  readonly name: TargetName;
  readonly direction: Direction;
  readonly target: number;
  readonly actual: number | null;
  readonly met: boolean;
}

export interface TrialGate {
  readonly targets: readonly GateTarget[];
  readonly metCount: number;
  readonly passed: boolean;
}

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

const TARGETS: readonly {
  readonly name: TargetName;
  readonly direction: Direction;
  readonly target: number;
}[] = [
  { name: "depth", direction: "atMost", target: 3 },
  { name: "parallel", direction: "atLeast", target: 8 },
  { name: "liveGates", direction: "atMost", target: 2 },
];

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

function isLiveGate(node: GraphNode | undefined): boolean {
  return (
    node !== undefined && (node.shape === "live-proof" || node.ownerAction)
  );
}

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

function fieldsOf(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  return Object.fromEntries(Object.entries(value));
}

function recordOf(text: string): Record<string, unknown> | undefined {
  try {
    return fieldsOf(JSON.parse(text));
  } catch {
    return undefined;
  }
}

function countOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : undefined;
}

function listOf(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const numbers: number[] = [];
  for (const item of value) {
    const count = countOf(item);
    if (count === undefined) {
      return undefined;
    }
    numbers.push(count);
  }
  return numbers;
}
