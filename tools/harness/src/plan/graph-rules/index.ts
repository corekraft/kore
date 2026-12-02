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
