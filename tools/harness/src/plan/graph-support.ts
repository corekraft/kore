import { buildWorkGraph, type GraphNode, type IssueInput } from "./graph.js";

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

export function nodeOf(issues: IssueInput[], number: number): GraphNode {
  const node = buildWorkGraph(issues).nodes.get(number);
  if (node === undefined) {
    throw new Error(`no node for #${number}`);
  }
  return node;
}
