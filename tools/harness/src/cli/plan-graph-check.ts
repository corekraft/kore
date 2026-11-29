// `plan graph-check <feature>`, `plan graph-check --from <file>` and `plan graph-check --all`: check one
// feature's work graph (ADR 0192), a draft graph file, or the whole open graph, and print the critical
// path, each cycle and each finding. --all is the audit-mode guardrail `graph-check-whole` (ADR 0080):
// it reports and exits 0 until that rule is set to enforce. Reads GitHub or a draft file; writes nothing.
import { parseBrief } from "../decision/index.js";
import {
  GuardrailError,
  modeOf,
  readInventory,
  type Mode,
} from "../guardrail/index.js";
import {
  GraphBuildError,
  buildWorkGraph,
  checkGraph,
  criticalPathOf,
  type Finding,
  type IssueInput,
  type WorkGraph,
} from "../plan/index.js";
import {
  CommandError,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { graphCheckHelp } from "./plan-graph-check-help.js";
import {
  measureLines,
  measureReportOf,
  measureRequestOf,
  type MeasureReport,
} from "./plan-graph-check-measure.js";
import { issuesOf, sourceOf, type Source } from "./plan-graph-check-source.js";

const FAILED = 1;

/** The guardrail rule that decides whether --all fails (ADR 0080). */
export const WHOLE_RULE = "graph-check-whole";

/** The critical path as the JSON report prints it; null when no ticket is open or the open tickets hold a loop. */
interface PathReport {
  readonly depth: number;
  readonly tickets: readonly number[];
  readonly proofTail: number;
}

/** The report; under --measure it also holds the trial measure, flat, as the record --baseline reads back. */
interface Report extends Partial<MeasureReport> {
  /** The parent issue, or null for a draft or a label. */
  readonly feature: number | null;
  readonly criticalPath: PathReport | null;
  /** Each loop of blocked-by links; a cycle fails the check. */
  readonly cycles: readonly Finding[];
  /** Every other finding; each fails the check, since the critical path is printed on its own. */
  readonly findings: readonly Finding[];
}

/**
 * The whole open graph's check, without the guardrail's mode: what `--all` prints, and what `lanes sync`
 * appends to every pass (#2202). The unshaped open tickets are legacy: counted and listed, and failed
 * only once the rule enforces.
 */
export interface WholeGraph {
  readonly criticalPath: PathReport | null;
  readonly cycles: readonly Finding[];
  readonly findings: readonly Finding[];
  readonly legacy: {
    readonly count: number;
    readonly issues: readonly number[];
  };
}

/** The whole-graph report `--all` prints: the check, and the mode the guardrail rule is in. */
interface WholeReport extends WholeGraph {
  readonly mode: Mode;
}

const isCycle = (finding: Finding) => finding.rule === "cycle";
const isPath = (finding: Finding) => finding.rule === "critical-path";
const isShape = (finding: Finding) => finding.rule === "shape";

/** The work graph the issues build; an issue list it cannot build is named with its fix. */
function graphOf(issues: readonly IssueInput[]): WorkGraph {
  try {
    return buildWorkGraph(issues);
  } catch (error) {
    if (error instanceof GraphBuildError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
}

function pathReportOf(graph: WorkGraph): PathReport | null {
  const path = criticalPathOf(graph);
  return path === undefined
    ? null
    : {
        depth: path.tickets.length,
        tickets: [...path.tickets],
        proofTail: path.proofTail,
      };
}

function reportOf(
  feature: number | null,
  issues: readonly IssueInput[],
): Report {
  const graph = graphOf(issues);
  const found = checkGraph(graph, issues, parseBrief);
  return {
    feature,
    criticalPath: pathReportOf(graph),
    cycles: found.filter(isCycle),
    findings: found.filter((finding) => !isCycle(finding) && !isPath(finding)),
  };
}

/** The whole open graph's check: the one `--all` runs, and the one `lanes sync` appends (#2202). */
export function wholeGraphOf(issues: readonly IssueInput[]): WholeGraph {
  const graph = graphOf(issues);
  const found = checkGraph(graph, issues, parseBrief);
  const legacy = found.filter(isShape).map((finding) => finding.issue);
  return {
    criticalPath: pathReportOf(graph),
    cycles: found.filter(isCycle),
    findings: found.filter(
      (finding) => !isCycle(finding) && !isPath(finding) && !isShape(finding),
    ),
    legacy: { count: legacy.length, issues: legacy },
  };
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

function pathLine(path: PathReport | null): string {
  return path === null
    ? "Critical path: none, because no ticket is open or the open tickets hold a loop (see the cycles)."
    : `Critical path: ${plural(path.depth, "ticket")} deep: ${path.tickets.map((n) => `#${n}`).join(" blocks ")}; proof tail ${plural(path.proofTail, "link")}.`;
}

function findingLines(finding: Finding): string[] {
  return [
    `${finding.rule} #${finding.issue}: ${finding.message}`,
    `  ${finding.fix}`,
  ];
}

function render(report: Report): string {
  const lines: string[] = [pathLine(report.criticalPath)];
  for (const finding of [...report.cycles, ...report.findings]) {
    lines.push(...findingLines(finding));
  }
  if (report.cycles.length + report.findings.length === 0) {
    lines.push("No findings.");
  }
  const { measure } = report;
  if (measure !== undefined) {
    lines.push(
      ...measureLines({
        feature: report.feature,
        label: report.label ?? null,
        measure,
        ...(report.baseline === undefined ? {} : { baseline: report.baseline }),
      }),
    );
  }
  return `${lines.join("\n")}\n`;
}

/** The failures a whole-graph report holds: every cycle, finding and legacy ticket. */
function failuresOf(report: WholeReport): number {
  return report.cycles.length + report.findings.length + report.legacy.count;
}

function legacyLine(report: WholeReport): string {
  const { count, issues } = report.legacy;
  const outcome =
    report.mode === "audit"
      ? "Reported, not failed, until the shape labelling pass backfills them."
      : "Each fails the check until it has a shape.";
  return `Legacy: ${plural(count, "open ticket")} with no shape: ${issues.map((n) => `#${n}`).join(", ")}. ${outcome}`;
}

function renderWhole(report: WholeReport): string {
  const lines: string[] = [
    report.mode === "audit"
      ? "Mode: audit (report only: exits 0 whatever it finds)."
      : "Mode: enforce (exits 1 on any cycle, finding or unshaped ticket).",
    pathLine(report.criticalPath),
  ];
  for (const finding of [...report.cycles, ...report.findings]) {
    lines.push(...findingLines(finding));
  }
  if (report.legacy.count > 0) {
    lines.push(legacyLine(report));
  }
  if (failuresOf(report) === 0) {
    lines.push("No findings.");
  }
  return `${lines.join("\n")}\n`;
}

/**
 * The mode the whole-graph rule is in, read from the inventory at the repository root. Until the rule's
 * entry lands in the inventory, the check is audit: it reports and exits 0, as the ticket asks.
 */
async function wholeModeOf(context: CommandContext): Promise<Mode> {
  const { deps } = context;
  const inventory = await readInventory(
    (path) => deps.fs.readFile(path),
    await deps.root(),
  ).catch((cause: unknown) => {
    if (cause instanceof GuardrailError) {
      throw new CommandError(cause.message);
    }
    throw cause;
  });
  if (
    !inventory.guardrails.some((guardrail) => guardrail.rule === WHOLE_RULE)
  ) {
    return "audit";
  }
  return modeOf(inventory, WHOLE_RULE);
}

/** `--all`: reads the mode first, so a missing inventory is named before any GitHub read. */
async function wholeRun(context: CommandContext): Promise<number> {
  const mode = await wholeModeOf(context);
  const issues = await issuesOf(context, { kind: "open" });
  const report: WholeReport = { mode, ...wholeGraphOf(issues) };
  context.deps.stdout(
    context.json ? `${JSON.stringify(report)}\n` : renderWhole(report),
  );
  return mode === "audit" || failuresOf(report) === 0 ? 0 : FAILED;
}

/** The feature or label --measure is of; --measure refuses --all and --from, so a source here is one of the two. */
function scopeOf(source: Source): {
  feature: number | null;
  label: string | null;
} {
  return {
    feature: source.kind === "feature" ? source.parent : null,
    label: source.kind === "label" ? source.label : null,
  };
}

async function graphCheckRun(context: CommandContext): Promise<number> {
  const source = sourceOf(context);
  const request = measureRequestOf(context, source);
  if (source.kind === "open") {
    return wholeRun(context);
  }
  const issues = await issuesOf(context, source);
  const report = reportOf(
    source.kind === "feature" ? source.parent : null,
    issues,
  );
  const measured: Report =
    request === undefined
      ? report
      : {
          ...report,
          ...(await measureReportOf(
            context,
            scopeOf(source),
            graphOf(issues),
            issues,
            request.baseline,
          )),
        };
  context.deps.stdout(
    context.json ? `${JSON.stringify(measured)}\n` : render(measured),
  );
  return measured.cycles.length + measured.findings.length === 0 ? 0 : FAILED;
}

export const graphCheckCommand: Command = {
  summary:
    "Checks one feature's work graph, a label's, a draft, or the whole open graph (--all): its critical path, each cycle and each finding",
  operand: "feature",
  options: {
    from: "string",
    all: "boolean",
    label: "string",
    measure: "boolean",
    baseline: "string",
  },
  help: graphCheckHelp,
  run: graphCheckRun,
};
