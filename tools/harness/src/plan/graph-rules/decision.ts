import type { BriefResult } from "../../decision/index.js";
import type { IssueInput, WorkGraph } from "../graph.js";
import type { Finding } from "./finding.js";

export type BriefParser = (body: string) => BriefResult;

export function decisionFindings(
  graph: WorkGraph,
  issues: readonly IssueInput[],
  parse: BriefParser,
): Finding[] {
  const bodies = new Map(issues.map((issue) => [issue.number, issue.body]));
  const found: Finding[] = [];
  for (const node of graph.nodes.values()) {
    if (node.state !== "open" || node.shape !== "decision") {
      continue;
    }
    const result = parse(bodies.get(node.number) ?? "");
    if ("missing" in result) {
      const count = result.missing.length;
      const reasons = result.missing
        .map((missing) => `${missing.field}: ${missing.reason}`)
        .join("; ");
      found.push({
        rule: "decision",
        severity: "error",
        issue: node.number,
        message: `#${node.number} is a decision without a usable brief: ${count} ${count === 1 ? "field is" : "fields are"} missing.`,
        fix: `Fix the brief on #${node.number}: ${reasons}.`,
      });
    }
  }
  return found;
}
