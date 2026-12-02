import { SHAPES, type WorkGraph } from "../graph.js";
import type { Finding } from "./finding.js";

export function shapeFindings(graph: WorkGraph): Finding[] {
  const found: Finding[] = [];
  for (const node of graph.nodes.values()) {
    if (node.state === "open" && node.shape === undefined && !node.spec) {
      found.push({
        rule: "shape",
        severity: "error",
        issue: node.number,
        message: `#${node.number} has no shape, so the graph cannot place it in a chain.`,
        fix: `Add one shape label to #${node.number}: ${SHAPES.map((shape) => `shape:${shape}`).join(", ")}.`,
      });
    }
  }
  return found;
}
