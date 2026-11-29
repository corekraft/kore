import type { WorkGraph } from "../graph.js";
import type { Finding } from "./finding.js";

/** The critical path: its tickets in order, and how many of its trailing links are needed-to-prove. */
export interface CriticalPath {
  readonly tickets: readonly number[];
  readonly proofTail: number;
}

/**
 * The critical path of the open tickets (ADR 0192): the longest chain, by how many tickets it
 * holds, with the proof tail at its end. Undefined where the open tickets hold a loop (the cycle
 * rule names the loop instead) or none is open.
 */
export function criticalPathOf(graph: WorkGraph): CriticalPath | undefined {
  const open = new Set(
    [...graph.nodes.values()]
      .filter((node) => node.state === "open")
      .map((node) => node.number),
  );
  const path = longestChain(open, successorsOf(graph, open));
  if (path === undefined) {
    return undefined;
  }
  return { tickets: path, proofTail: proofTailOf(graph, path) };
}

/** The critical path as information only: the chain and its proof tail, in one finding. */
export function criticalPathFindings(graph: WorkGraph): Finding[] {
  const path = criticalPathOf(graph);
  if (path === undefined) {
    return [];
  }
  const { tickets, proofTail: tail } = path;
  const depth = tickets.length;
  return [
    {
      rule: "critical-path",
      severity: "info",
      issue: tickets[0] ?? 0,
      message: `The critical path is ${depth} ${depth === 1 ? "ticket" : "tickets"} deep: ${tickets.map((number) => `#${number}`).join(" blocks ")}; its proof tail is ${tail} ${tail === 1 ? "link" : "links"}.`,
      fix: "Nothing to fix; this is the chain the rest of the work waits on. To shorten it, remove a blocked-by link that is not a real dependency, or let a build run against a stub behind a flag (ADR 0192).",
    },
  ];
}

/** The open links, each blocker to the tickets it blocks, in ascending order. */
function successorsOf(
  graph: WorkGraph,
  open: ReadonlySet<number>,
): Map<number, number[]> {
  const successors = new Map<number, number[]>();
  for (const number of open) {
    successors.set(number, []);
  }
  for (const edge of graph.edges) {
    if (open.has(edge.blocker) && open.has(edge.blocked)) {
      successors.get(edge.blocker)?.push(edge.blocked);
    }
  }
  for (const list of successors.values()) {
    list.sort((a, b) => a - b);
  }
  return successors;
}

/**
 * The longest chain, as its tickets in order, or undefined when the links hold a loop. Ties go to
 * the chain that starts at the lowest issue number, then to the lowest next ticket at each step.
 */
export function longestChain(
  open: ReadonlySet<number>,
  successors: ReadonlyMap<number, readonly number[]>,
): number[] | undefined {
  const depth = new Map<number, number>();
  const next = new Map<number, number | undefined>();
  const active = new Set<number>();
  let loop = false;
  const measure = (node: number): number => {
    const known = depth.get(node);
    if (known !== undefined) {
      return known;
    }
    if (active.has(node)) {
      loop = true;
      return 0;
    }
    active.add(node);
    let best = 0;
    let after: number | undefined;
    for (const succ of successors.get(node) ?? []) {
      const reach = measure(succ);
      if (reach > best) {
        best = reach;
        after = succ;
      }
    }
    active.delete(node);
    depth.set(node, best + 1);
    next.set(node, after);
    return best + 1;
  };
  const starts = [...open].sort((a, b) => a - b);
  for (const number of starts) {
    measure(number);
  }
  if (loop || starts.length === 0) {
    return undefined;
  }
  let head = starts[0] ?? 0;
  for (const number of starts) {
    if ((depth.get(number) ?? 0) > (depth.get(head) ?? 0)) {
      head = number;
    }
  }
  const chain: number[] = [];
  for (
    let node: number | undefined = head;
    node !== undefined;
    node = next.get(node)
  ) {
    chain.push(node);
  }
  return chain;
}

/** How many of the chain's last links are needed-to-prove, counted back from its end. */
function proofTailOf(graph: WorkGraph, chain: readonly number[]): number {
  let tail = 0;
  for (let i = chain.length - 1; i > 0; i -= 1) {
    const blocker = chain[i - 1];
    const blocked = chain[i];
    const link = graph.edges.find(
      (edge) => edge.blocker === blocker && edge.blocked === blocked,
    );
    if (link?.kind !== "needed-to-prove") {
      break;
    }
    tail += 1;
  }
  return tail;
}
