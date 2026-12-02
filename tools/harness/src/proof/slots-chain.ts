export interface ChainGraph {
  files: ReadonlyMap<number, readonly string[]>;
  edges: readonly { readonly blocker: number; readonly blocked: number }[];
}

export interface Chain {
  files: string[];
  edges: string[];
}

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
