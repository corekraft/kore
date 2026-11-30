import type { WorkGraph } from "../graph.js";
import type { Finding } from "./finding.js";

/**
 * An owner action that other open tickets wait on is a decision instead (ADR 0191): the owner's
 * answer then carries a brief and unblocks the dependents, which an action alone cannot do.
 */
export function ownerActionFindings(graph: WorkGraph): Finding[] {
  const found: Finding[] = [];
  for (const node of graph.nodes.values()) {
    if (
      node.state !== "open" ||
      !node.ownerAction ||
      node.shape === "decision"
    ) {
      continue;
    }
    const dependents = graph.edges
      .filter(
        (edge) =>
          edge.blocker === node.number &&
          graph.nodes.get(edge.blocked)?.state === "open",
      )
      .map((edge) => edge.blocked);
    if (dependents.length === 0) {
      continue;
    }
    const list = dependents.map((number) => `#${number}`).join(", ");
    found.push({
      rule: "owner-action",
      severity: "error",
      issue: node.number,
      message: `#${node.number} is an owner action with ${dependents.length} ${dependents.length === 1 ? "dependent" : "dependents"}: ${list}.`,
      fix: `File #${node.number} as a decision: give it shape:decision and a decision brief, then block ${list} on it (ADR 0191).`,
    });
  }
  return found;
}
