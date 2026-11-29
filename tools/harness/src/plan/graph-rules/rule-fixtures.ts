import type {
  EdgeKind,
  GraphEdge,
  GraphNode,
  IssueState,
  Shape,
  WorkGraph,
} from "../graph.js";

/** A ticket with the shape and owner-action flag a rule fixture needs; it has no product or files. */
export function ticket(
  number: number,
  options: {
    readonly shape?: Shape;
    readonly ownerAction?: boolean;
    readonly state?: IssueState;
  } = {},
): GraphNode {
  return {
    number,
    state: options.state ?? "open",
    shape: options.shape,
    product: undefined,
    files: [],
    ownerAction: options.ownerAction ?? false,
  };
}

/** A blocked-by link: `blocker` blocks `blocked`, of the given kind. */
export function link(
  blocker: number,
  blocked: number,
  kind: EdgeKind = "needed-to-build",
): GraphEdge {
  return { blocker, blocked, kind, hotFile: false };
}

/** A work graph of the given tickets and links, built as the rules read it. */
export function graphOf(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): WorkGraph {
  return { nodes: new Map(nodes.map((node) => [node.number, node])), edges };
}
