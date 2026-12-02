import type {
  EdgeKind,
  GraphEdge,
  GraphNode,
  IssueState,
  Shape,
  WorkGraph,
} from "../graph.js";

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

export function link(
  blocker: number,
  blocked: number,
  kind: EdgeKind = "needed-to-build",
  hotFile = false,
): GraphEdge {
  return { blocker, blocked, kind, hotFile };
}

export function graphOf(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): WorkGraph {
  return { nodes: new Map(nodes.map((node) => [node.number, node])), edges };
}
