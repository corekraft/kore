// The measure run of `plan graph-check --measure` (plan 18 Step 3): the trial's three numbers for a
// feature or a label, the change against a saved `--measure --json` record (--baseline), and the 2-of-3
// gate. It reads the baseline file and writes nothing.
import { resolve } from "node:path";
import {
  GraphMeasureError,
  compareMeasures,
  gateOf,
  measureOf,
  parseMeasureRecord,
  type GraphMeasure,
  type IssueInput,
  type MeasureComparison,
  type TargetName,
  type TrialGate,
  type WorkGraph,
} from "../plan/index.js";
import { CommandError, type CommandContext } from "../runtime/index.js";
import type { Source } from "./plan-graph-check-source.js";

/** What `--measure` asks for: the baseline record to compare with, when one is given. */
export interface MeasureRequest {
  readonly baseline: string | undefined;
}

/** The change against a saved record: its measure, each number's change, and the gate on the new numbers. */
export interface MeasureBaseline {
  readonly file: string;
  readonly measure: GraphMeasure;
  readonly comparison: MeasureComparison;
  readonly gate: TrialGate;
}

/** The measure of one feature or label, and the baseline when one was given. */
export interface MeasureReport {
  readonly feature: number | null;
  readonly label: string | null;
  readonly measure: GraphMeasure;
  readonly baseline?: MeasureBaseline;
}

const NAMES: Readonly<Record<TargetName, string>> = {
  depth: "Chain depth",
  parallel: "Parallel items",
  liveGates: "Live gates",
};

/** The request --measure makes, or undefined without it. --baseline needs --measure, and --measure needs a feature or a label. */
export function measureRequestOf(
  { options }: CommandContext,
  source: Source,
): MeasureRequest | undefined {
  const { baseline } = options;
  if (options.measure !== true) {
    if (baseline !== undefined) {
      throw new CommandError(
        "--baseline compares a --measure run, so give --measure with it, such as `harness plan graph-check 2154 --measure --baseline before.json`.",
      );
    }
    return undefined;
  }
  if (source.kind === "open" || source.kind === "draft") {
    throw new CommandError(
      "--measure reads a feature or a label, so leave out --all and --from. Give a feature number, such as `harness plan graph-check 2154 --measure`, or a label with --label.",
    );
  }
  if (baseline !== undefined && typeof baseline !== "string") {
    throw new CommandError(
      "--baseline needs the path of a --measure --json record, such as `--baseline before.json`.",
    );
  }
  return { baseline };
}

/** The measure of the graph, and its change and gate against the baseline record when one is given. */
export async function measureReportOf(
  context: CommandContext,
  scope: { readonly feature: number | null; readonly label: string | null },
  graph: WorkGraph,
  issues: readonly IssueInput[],
  baseline: string | undefined,
): Promise<MeasureReport> {
  const measure = measureOf(graph, issues);
  const report = { ...scope, measure };
  if (baseline === undefined) {
    return report;
  }
  const before = await baselineOf(context, baseline);
  return {
    ...report,
    baseline: {
      file: baseline,
      measure: before,
      comparison: compareMeasures(before, measure),
      gate: gateOf(measure),
    },
  };
}

/** The lines the measure prints after the check: the three numbers, then the baseline and gate when given. */
export function measureLines(report: MeasureReport): string[] {
  const { measure } = report;
  const scope =
    report.label === null
      ? `feature #${report.feature}`
      : `label ${report.label}`;
  const lines = [
    `Trial measure for ${scope}:`,
    `  Chain depth: ${depthText(measure)}`,
    `  Parallel items (open, unblocked, unassigned contracts and implementations): ${measure.parallel}${ticketList(measure.parallelItems)}`,
    `  Live gates on the critical path (live-proof and owner-action tickets): ${measure.liveGates}${ticketList(measure.liveGateItems)}`,
  ];
  if (report.baseline !== undefined) {
    lines.push(...baselineLines(report.baseline));
  }
  return lines;
}

/** The baseline record the run reads: a missing or unreadable file, or one the record reader refuses, is named with its fix. */
async function baselineOf(
  { deps }: CommandContext,
  file: string,
): Promise<GraphMeasure> {
  const path = resolve(deps.cwd, file);
  let text: string;
  try {
    text = await deps.fs.readFile(path);
  } catch (error) {
    throw new CommandError(
      `Cannot read the baseline record ${path} (${error instanceof Error ? error.message : "unreadable"}). Check the path, then rerun.`,
    );
  }
  try {
    return parseMeasureRecord(text);
  } catch (error) {
    if (error instanceof GraphMeasureError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
}

function depthText(measure: GraphMeasure): string {
  if (measure.depth === null) {
    return "none, because no ticket is open or the open tickets hold a loop (see the cycles).";
  }
  const tickets = `${measure.depth} ${measure.depth === 1 ? "ticket" : "tickets"}`;
  return `${tickets}, ${measure.criticalPath.map((n) => `#${n}`).join(" blocks ")}.`;
}

function ticketList(numbers: readonly number[]): string {
  return numbers.length === 0
    ? ""
    : ` (${numbers.map((n) => `#${n}`).join(", ")})`;
}

function baselineLines(baseline: MeasureBaseline): string[] {
  const { comparison, gate } = baseline;
  return [
    `Against baseline ${baseline.file}:`,
    `  Chain depth: ${changeText(comparison.depth)}`,
    `  Parallel items: ${changeText(comparison.parallel)}`,
    `  Live gates: ${changeText(comparison.liveGates)}`,
    `Gate (two of three targets needed): ${gate.passed ? "passed" : "not passed"}, ${gate.metCount} of ${gate.targets.length} met.`,
    ...gate.targets.map(
      (target) =>
        `  ${NAMES[target.name]} ${target.target} or ${target.direction === "atMost" ? "less" : "more"}: ${target.met ? "met" : "not met"} (${target.actual ?? "none"}).`,
    ),
  ];
}

function changeText(change: MeasureComparison["depth"]): string {
  const before = change.before ?? "none";
  const after = change.after ?? "none";
  if (change.change === null) {
    return `${before} to ${after}.`;
  }
  const signed = `${change.change >= 0 ? "+" : ""}${change.change}`;
  return `${before} to ${after} (${signed}).`;
}
