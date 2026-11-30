import type { WorkGraph } from "../graph.js";
import type { Finding } from "./finding.js";

/**
 * Every loop of blocked-by links, each listed once: a loop is named from its lowest issue. Loops
 * are read over the whole graph, closed issues included, since a loop among them is still a
 * wrong link.
 */
export function cycleFindings(graph: WorkGraph): Finding[] {
  return loopsOf(graph).map((loop) => findingOf(loop));
}

/** Each loop as its issues in order, starting at the lowest; a self-blocking issue is a loop of one. */
function loopsOf(graph: WorkGraph): number[][] {
  const successors = new Map<number, number[]>();
  for (const number of graph.nodes.keys()) {
    successors.set(number, []);
  }
  for (const edge of graph.edges) {
    successors.get(edge.blocker)?.push(edge.blocked);
  }
  const loops: number[][] = [];
  for (const component of cyclicComponents(successors)) {
    const members = new Set(component);
    for (const start of [...component].sort((a, b) => a - b)) {
      loops.push(...loopsFrom(start, members, successors));
    }
  }
  return loops.sort(compareLoops);
}

/** The loops that begin at `start`, using only members above it, so each loop is found once. */
function loopsFrom(
  start: number,
  members: ReadonlySet<number>,
  successors: ReadonlyMap<number, readonly number[]>,
): number[][] {
  const loops: number[][] = [];
  const path = [start];
  const onPath = new Set([start]);
  const walk = (node: number): void => {
    for (const next of successors.get(node) ?? []) {
      if (next === start) {
        loops.push([...path]);
      } else if (next > start && members.has(next) && !onPath.has(next)) {
        path.push(next);
        onPath.add(next);
        walk(next);
        path.pop();
        onPath.delete(next);
      }
    }
  };
  walk(start);
  return loops;
}

/** The strongly connected groups that hold a loop: more than one issue, or one that blocks itself. */
function cyclicComponents(
  successors: ReadonlyMap<number, readonly number[]>,
): number[][] {
  return stronglyConnected(successors).filter((component) => {
    const [only = 0] = component;
    return component.length > 1 || (successors.get(only) ?? []).includes(only);
  });
}

/** Tarjan's strongly connected groups, each as its issue numbers. */
function stronglyConnected(
  successors: ReadonlyMap<number, readonly number[]>,
): number[][] {
  const index = new Map<number, number>();
  const low = new Map<number, number>();
  const stack: number[] = [];
  const onStack = new Set<number>();
  const groups: number[][] = [];
  const visit = (node: number): void => {
    index.set(node, index.size);
    low.set(node, index.get(node) ?? 0);
    stack.push(node);
    onStack.add(node);
    for (const next of successors.get(node) ?? []) {
      if (!index.has(next)) {
        visit(next);
        low.set(node, Math.min(low.get(node) ?? 0, low.get(next) ?? 0));
      } else if (onStack.has(next)) {
        low.set(node, Math.min(low.get(node) ?? 0, index.get(next) ?? 0));
      }
    }
    if (low.get(node) === index.get(node)) {
      const group: number[] = [];
      for (
        let member = stack.pop();
        member !== undefined;
        member = stack.pop()
      ) {
        onStack.delete(member);
        group.push(member);
        if (member === node) {
          break;
        }
      }
      groups.push(group);
    }
  };
  for (const node of successors.keys()) {
    if (!index.has(node)) {
      visit(node);
    }
  }
  return groups;
}

/** Loops in order: by their issues, element by element, so the same graph always lists the same way. */
function compareLoops(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return a.length - b.length;
}

function findingOf(loop: readonly number[]): Finding {
  const [first = 0] = loop;
  const ring = [...loop, first];
  const chain = ring.map((number) => `#${number}`).join(" blocks ");
  if (loop.length === 1) {
    return {
      rule: "cycle",
      severity: "error",
      issue: first,
      message: `#${first} is blocked by itself, so it can never start.`,
      fix: `Remove the blocked-by link from #${first} to itself on GitHub.`,
    };
  }
  const links = loop
    .map((number, i) => `#${ring[i + 1] ?? first} is blocked by #${number}`)
    .join("; ");
  return {
    rule: "cycle",
    severity: "error",
    issue: first,
    message: `Issues ${chain} form a loop, so none of them can start first.`,
    fix: `Remove one of these blocked-by links on GitHub, the one that is not a real dependency: ${links}.`,
  };
}
