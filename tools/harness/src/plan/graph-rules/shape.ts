import { SHAPES, type WorkGraph } from "../graph.js";
import type { Finding } from "./finding.js";

/**
 * Every open ticket carries one shape label (ADR 0192). An open spec issue is exempt: a spec parent
 * is not a ticket a writer builds, so it carries no shape (docs/agents/shape-backfill-2026-11-29.md).
 * Only this rule exempts a spec; it stays a graph node that every other rule checks.
 */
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
