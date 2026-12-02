import type { WorkGraph } from "../graph.js";
import type { Finding } from "./finding.js";

export function activationFindings(graph: WorkGraph): Finding[] {
  const found: Finding[] = [];
  for (const node of graph.nodes.values()) {
    if (node.state !== "open" || node.shape !== "activation") {
      continue;
    }
    const proved = graph.edges.some(
      (edge) =>
        edge.blocked === node.number &&
        graph.nodes.get(edge.blocker)?.shape === "live-proof",
    );
    if (!proved) {
      found.push({
        rule: "activation",
        severity: "error",
        issue: node.number,
        message: `#${node.number} is an activation with no live-proof blocker, so nothing proves its flag first.`,
        fix: `Make the live-proof ticket for this flag block #${node.number}: add a blocked-by link from that proof to #${node.number}.`,
      });
    }
  }
  return found;
}
