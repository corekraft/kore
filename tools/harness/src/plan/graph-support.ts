import { buildWorkGraph, type GraphNode, type IssueInput } from "./graph.js";

/** A ticket as the caller read it from GitHub; a spec overrides only what it tests. */
export function issue(
  overrides: Partial<IssueInput> & { number: number },
): IssueInput {
  return {
    state: "open",
    labels: [],
    body: "",
    blockedBy: [],
    ...overrides,
  };
}

/** The node the graph builds for one issue number. */
export function nodeOf(issues: IssueInput[], number: number): GraphNode {
  const node = buildWorkGraph(issues).nodes.get(number);
  if (node === undefined) {
    throw new Error(`no node for #${number}`);
  }
  return node;
}
