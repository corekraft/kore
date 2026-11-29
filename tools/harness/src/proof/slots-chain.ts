// A flag's chain: the issues its change depends on, with the files they touch and the edges between them (plan 18, Step 3; ADR 0194). Pure: the caller passes the work graph's files and edges in.

/** The part of the work graph a chain reads: each issue's files, and every blocked-by edge. */
export interface ChainGraph {
  /** The paths in each issue's ## Files section. An issue the graph does not list has none. */
  files: ReadonlyMap<number, readonly string[]>;
  /** Each edge runs from the blocker to the issue it blocks. */
  edges: readonly { readonly blocker: number; readonly blocked: number }[];
}

export interface Chain {
  /** The distinct paths the chain's issues change, sorted. */
  files: string[];
  /** Each edge between two issues of the chain, once, as `#blocker>#blocked`, sorted. */
  edges: string[];
}

/**
 * The chain of a flag whose change is the given issues: those issues and every issue they
 * transitively wait on. A cycle in the edges ends, since each issue joins the chain once.
 */
export function chainOf(items: readonly number[], graph: ChainGraph): Chain {
  const members = new Set<number>(items);
  const pending = [...items];
  while (pending.length > 0) {
    const issue = pending.pop();
    for (const edge of graph.edges) {
      if (edge.blocked === issue && !members.has(edge.blocker)) {
        members.add(edge.blocker);
        pending.push(edge.blocker);
      }
    }
  }
  const files = new Set<string>();
  for (const member of members) {
    for (const path of graph.files.get(member) ?? []) {
      files.add(path);
    }
  }
  const edges = new Set<string>();
  for (const edge of graph.edges) {
    if (members.has(edge.blocked) && members.has(edge.blocker)) {
      edges.add(`#${edge.blocker}>#${edge.blocked}`);
    }
  }
  return { files: [...files].sort(), edges: [...edges].sort() };
}
