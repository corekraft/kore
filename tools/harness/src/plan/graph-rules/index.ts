// oxlint-disable import/max-dependencies -- the rules index wires every graph-check rule, one module per rule
/**
 * The graph-check rules index (ADR 0192): runs every rule over the work graph and lists the
 * findings sorted by rule, then issue, then message, so the same graph always reads the same way.
 * Pure: the caller reads GitHub and passes the issues in.
 */

import type { IssueInput, WorkGraph } from "../graph.js";
import { activationFindings } from "./activation.js";
import { crossProductFindings } from "./cross-product.js";
import { criticalPathFindings } from "./critical-path.js";
import { cycleFindings } from "./cycles.js";
import { decisionFindings, type BriefParser } from "./decision.js";
import { RULES, type Finding } from "./finding.js";
import { ownerActionFindings } from "./owner-action.js";
import { sharedFileFindings } from "./shared-file.js";
import { shapeFindings } from "./shape.js";

export {
  RULES,
  type Finding,
  type RuleName,
  type Severity,
} from "./finding.js";
export { criticalPathOf, type CriticalPath } from "./critical-path.js";

/**
 * Every graph-check rule over the graph. The decision rule reads each issue's body through `parse`,
 * which the caller passes as decide's brief parser, so this module does not import the decision
 * domain: that import would close a loop through the hook domain back to plan.
 */
export function checkGraph(
  graph: WorkGraph,
  issues: readonly IssueInput[],
  parse: BriefParser,
): Finding[] {
  return [
    ...cycleFindings(graph),
    ...criticalPathFindings(graph),
    ...shapeFindings(graph),
    ...activationFindings(graph),
    ...decisionFindings(graph, issues, parse),
    ...ownerActionFindings(graph),
    ...sharedFileFindings(graph),
    ...crossProductFindings(graph),
  ].sort(compareFindings);
}

function compareFindings(a: Finding, b: Finding): number {
  return (
    RULES.indexOf(a.rule) - RULES.indexOf(b.rule) ||
    a.issue - b.issue ||
    compareText(a.message, b.message) ||
    compareText(a.fix, b.fix)
  );
}

function compareText(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}
