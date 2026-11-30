import type {
  EdgeKind,
  GraphEdge,
  GraphNode,
  IssueState,
  Shape,
  WorkGraph,
} from "../graph.js";

/**
 * A ticket with the shape, product, files and owner-action flag a rule fixture needs. It has no
 * product or files unless the spec gives them.
 */
export function ticket(
  number: number,
  options: {
    readonly shape?: Shape;
    readonly ownerAction?: boolean;
    readonly spec?: boolean;
    readonly state?: IssueState;
    readonly product?: string;
    readonly files?: readonly string[];
  } = {},
): GraphNode {
  return {
    number,
    state: options.state ?? "open",
    shape: options.shape,
    product: options.product,
    files: options.files ?? [],
    ownerAction: options.ownerAction ?? false,
    spec: options.spec ?? false,
  };
}

/** A blocked-by link: `blocker` blocks `blocked`, of the given kind; a hot-file link exists only for a shared file. */
export function link(
  blocker: number,
  blocked: number,
  kind: EdgeKind = "needed-to-build",
  hotFile = false,
): GraphEdge {
  return { blocker, blocked, kind, hotFile };
}

/** A work graph of the given tickets and links, built as the rules read it. */
export function graphOf(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): WorkGraph {
  return { nodes: new Map(nodes.map((node) => [node.number, node])), edges };
}
