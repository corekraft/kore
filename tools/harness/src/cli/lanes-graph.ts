import type { Finding, IssueInput } from "../plan/index.js";
import { CommandError, type CommandContext } from "../runtime/index.js";
import { wholeGraphOf } from "./plan-graph-check.js";
import { issuesOf } from "./plan-graph-check-source.js";

export const TOP_FINDINGS = 5;

export interface GraphSummary {
  readonly findings: number;
  readonly legacy: number;
  readonly top: readonly Finding[];
}

export interface GraphFailure {
  readonly error: string;
}

export type GraphReport = GraphSummary | GraphFailure;

export type OpenGraph =
  { readonly issues: readonly IssueInput[] } | GraphFailure;

export async function openGraphOf(context: CommandContext): Promise<OpenGraph> {
  try {
    return { issues: await issuesOf(context, { kind: "open" }) };
  } catch (error) {
    if (error instanceof CommandError) {
      return { error: error.message };
    }
    throw error;
  }
}

export async function graphReportOf(
  context: CommandContext,
  open?: OpenGraph,
): Promise<GraphReport> {
  try {
    const read = open ?? (await openGraphOf(context));
    if ("error" in read) {
      return read;
    }
    const report = wholeGraphOf(read.issues);
    const found = [...report.cycles, ...report.findings];
    return {
      findings: found.length,
      legacy: report.legacy.count,
      top: found.slice(0, TOP_FINDINGS),
    };
  } catch (error) {
    if (error instanceof CommandError) {
      return { error: error.message };
    }
    throw error;
  }
}

const HEAD =
  "Graph check, whole open graph (report only, the sync is unaffected)";

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

function findingLines(finding: Finding): string[] {
  return [
    `${finding.rule} #${finding.issue}: ${finding.message}`,
    `  ${finding.fix}`,
  ];
}

export function renderGraph(report: GraphReport): string {
  if ("error" in report) {
    return `${HEAD}: could not run: ${report.error}\n`;
  }
  const legacy = `${plural(report.legacy, "open ticket")} with no shape (legacy)`;
  if (report.findings === 0) {
    return `${HEAD}: no findings; ${legacy}.\n`;
  }
  const lines = [
    `${HEAD}: ${plural(report.findings, "finding")}; ${legacy}.`,
    ...report.top.flatMap(findingLines),
  ];
  const unnamed = report.findings - report.top.length;
  if (unnamed > 0) {
    lines.push(
      `${unnamed} more: run harness plan graph-check --all for the full list.`,
    );
  }
  return `${lines.join("\n")}\n`;
}
