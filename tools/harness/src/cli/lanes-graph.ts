// `lanes sync`'s graph report (#2202): the whole open graph, checked the way `plan graph-check --all`
// checks it, and printed after every sync pass. It is report-only. A check that cannot run, and any
// finding it makes, is reported here and never changes the sync's exit code: the sync's job is placement.
import type { Finding, IssueInput } from "../plan/index.js";
import { CommandError, type CommandContext } from "../runtime/index.js";
import { wholeGraphOf } from "./plan-graph-check.js";
import { issuesOf } from "./plan-graph-check-source.js";

/** How many findings the report names; the rest are counted, and `plan graph-check --all` lists them. */
export const TOP_FINDINGS = 5;

/** The check's counts and its top findings: cycles first, then the other findings, in the order the check made them. */
export interface GraphSummary {
  /** Cycles and findings together; the legacy unshaped tickets are counted apart. */
  readonly findings: number;
  readonly legacy: number;
  readonly top: readonly Finding[];
}

/** The check could not run: the reason, which names its fix. */
export interface GraphFailure {
  readonly error: string;
}

export type GraphReport = GraphSummary | GraphFailure;

/**
 * The whole open graph, read once per pass (#2234): its issues, or the reason GitHub refused the read. Each
 * issue is one GitHub call, so a pass shares this one read between its next-lead line and its graph report.
 */
export type OpenGraph =
  { readonly issues: readonly IssueInput[] } | GraphFailure;

/** Reads the whole open graph through the source `plan graph-check --all` reads; a refused read comes back as its reason. */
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

/**
 * Checks the whole open graph, once: the one a pass already read (`open`), or one read here. An expected
 * failure (a read GitHub refused, or issues that build no graph) comes back as the reason; anything else is
 * a bug and propagates.
 */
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

/** The graph report as text: its counts on the first line, then each top finding with its fix. */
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
