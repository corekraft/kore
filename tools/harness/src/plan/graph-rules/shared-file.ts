import type { GraphNode, WorkGraph } from "../graph.js";
import type { Finding } from "./finding.js";

/**
 * Two open tickets that nothing blocks, and that touch the same file or one inside the other's
 * directory, need a blocked-by link between them (ADR 0192): built in parallel, they collide. A
 * ticket with an open blocker is not compared, since it is not ready to run beside the other yet.
 */
export function sharedFileFindings(graph: WorkGraph): Finding[] {
  const linked = new Set(
    graph.edges.map((edge) => pairKey(edge.blocker, edge.blocked)),
  );
  const ready = [...graph.nodes.values()]
    .filter((node) => node.state === "open" && !isBlocked(node.number, graph))
    .sort((a, b) => a.number - b.number);
  const found: Finding[] = [];
  ready.forEach((first, index) => {
    for (const second of ready.slice(index + 1)) {
      if (linked.has(pairKey(first.number, second.number))) {
        continue;
      }
      const shared = sharedPath(first, second);
      if (shared !== undefined) {
        found.push(findingOf(first, second, shared));
      }
    }
  });
  return found;
}

/** Whether an open ticket blocks this one: a blocked-by link to a ticket that is still open. */
function isBlocked(number: number, graph: WorkGraph): boolean {
  return graph.edges.some(
    (edge) =>
      edge.blocked === number &&
      graph.nodes.get(edge.blocker)?.state === "open",
  );
}

/** The first pair of paths, one from each ticket, that name the same file or a directory holding the other. */
function sharedPath(
  first: GraphNode,
  second: GraphNode,
): readonly [string, string] | undefined {
  for (const mine of first.files) {
    for (const theirs of second.files) {
      if (overlaps(mine, theirs)) {
        return [mine, theirs];
      }
    }
  }
  return undefined;
}

/** Whether two paths name the same file, or one names a directory that holds the other. */
function overlaps(a: string, b: string): boolean {
  const x = normalize(a);
  const y = normalize(b);
  return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`);
}

/** A path without a leading `./` or a trailing slash, so `dir` and `dir/` name one directory. */
function normalize(path: string): string {
  return path.replace(/^\.\//, "").replace(/\/+$/, "");
}

/** A pair of issues in one fixed order, so either direction of a link reads the same. */
function pairKey(a: number, b: number): string {
  return `${Math.min(a, b)}-${Math.max(a, b)}`;
}

function findingOf(
  first: GraphNode,
  second: GraphNode,
  [mine, theirs]: readonly [string, string],
): Finding {
  const a = first.number;
  const b = second.number;
  const message = `#${a} touches ${mine} and #${b} touches ${theirs}, which share a file or a directory, and no blocked-by link joins them.`;
  if (crossesProducts(first, second)) {
    // The cross-product rule refuses a hot-file link between two products, so the advice cannot be that link.
    return {
      rule: "shared-file",
      severity: "error",
      issue: a,
      message,
      fix: `#${a} and #${b} are different products, so a hot-file link between them is refused: give the shared file to one of the two products, or route the change through a shape:contract ticket that the other product builds against (ADR 0192).`,
    };
  }
  return {
    rule: "shared-file",
    severity: "error",
    issue: a,
    message,
    fix: `Add a blocked-by link between #${a} and #${b} on GitHub, so one waits for the other. If the link exists only for the shared file, label the blocked ticket edge:hot-file and name the file in its ## Edges section (ADR 0192).`,
  };
}

/** Whether both tickets are labelled, and with different products; an unlabelled ticket is not judged across products. */
function crossesProducts(first: GraphNode, second: GraphNode): boolean {
  return (
    first.product !== undefined &&
    second.product !== undefined &&
    first.product !== second.product
  );
}
