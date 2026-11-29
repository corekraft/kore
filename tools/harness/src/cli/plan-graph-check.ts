// `plan graph-check <feature>` and `plan graph-check --from <file>`: checks one feature's work graph
// (ADR 0192) and prints its critical path, each cycle and each finding. Reads GitHub or a draft file;
// writes nothing.
import { resolve } from "node:path";
import { parseBrief } from "../decision/index.js";
import {
  GraphBuildError,
  GraphReadError,
  buildWorkGraph,
  checkGraph,
  criticalPathOf,
  readGraphIssues,
  type Finding,
  type IssueInput,
  type WorkGraph,
} from "../plan/index.js";
import {
  CommandError,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { draftIssues } from "./plan-graph-check-draft.js";
import { graphCheckHelp } from "./plan-graph-check-help.js";
import { QueueError } from "./queue-error.js";
import { repoName } from "./queue-gh.js";

const FAILED = 1;

/** Where the graph comes from: a feature's parent issue on GitHub, or a draft file. */
type Source =
  | { readonly kind: "feature"; readonly parent: number }
  | { readonly kind: "draft"; readonly file: string };

/** The critical path as the JSON report prints it; null when no ticket is open or the open tickets hold a loop. */
interface PathReport {
  readonly depth: number;
  readonly tickets: readonly number[];
  readonly proofTail: number;
}

interface Report {
  /** The parent issue, or null for a draft. */
  readonly feature: number | null;
  readonly criticalPath: PathReport | null;
  /** Each loop of blocked-by links; a cycle fails the check. */
  readonly cycles: readonly Finding[];
  /** Every other finding; each fails the check, since the critical path is printed on its own. */
  readonly findings: readonly Finding[];
}

function sourceOf({ operand, options }: CommandContext): Source {
  // A dotted read, not options["from"]: the bundle's import scan reads a quoted `from` as a module specifier.
  const from = options.from;
  if (from !== undefined && typeof from !== "string") {
    throw new CommandError(
      "--from needs the path of a draft graph file, such as `harness plan graph-check --from draft.json`.",
    );
  }
  if (from !== undefined) {
    if (operand !== undefined) {
      throw new CommandError(
        "Give a feature or --from <file>, not both. A draft is checked on its own, so leave out the feature number.",
      );
    }
    return { kind: "draft", file: from };
  }
  if (operand === undefined || !/^\d+$/.test(operand) || Number(operand) < 1) {
    throw new CommandError(
      "Missing or invalid feature. Give the parent issue number, such as `harness plan graph-check 2154`, or `harness plan graph-check --from <file>` for a draft.",
    );
  }
  return { kind: "feature", parent: Number(operand) };
}

/** The issues the graph reads: a feature from GitHub with every issue it is blocked by, or a draft file. */
async function issuesOf(
  context: CommandContext,
  source: Source,
): Promise<IssueInput[]> {
  const { deps } = context;
  if (source.kind === "draft") {
    const path = resolve(deps.cwd, source.file);
    let text: string;
    try {
      text = await deps.fs.readFile(path);
    } catch (error) {
      throw new CommandError(
        `Cannot read the draft graph ${path} (${error instanceof Error ? error.message : "unreadable"}). Check the path, then rerun.`,
      );
    }
    return draftIssues(text);
  }
  try {
    const repo = await repoName(context, await deps.root());
    return await readGraphIssues(deps.runner, repo, {
      kind: "feature",
      parent: source.parent,
    });
  } catch (error) {
    if (error instanceof GraphReadError || error instanceof QueueError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
}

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

function reportOf(
  feature: number | null,
  issues: readonly IssueInput[],
): Report {
  const graph = graphOf(issues);
  const path = criticalPathOf(graph);
  const found = checkGraph(graph, issues, parseBrief);
  return {
    feature,
    criticalPath:
      path === undefined
        ? null
        : {
            depth: path.tickets.length,
            tickets: [...path.tickets],
            proofTail: path.proofTail,
          },
    cycles: found.filter((finding) => finding.rule === "cycle"),
    findings: found.filter(
      (finding) => finding.rule !== "cycle" && finding.rule !== "critical-path",
    ),
  };
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

function render(report: Report): string {
  const lines: string[] = [];
  const path = report.criticalPath;
  lines.push(
    path === null
      ? "Critical path: none, because no ticket is open or the open tickets hold a loop (see the cycles)."
      : `Critical path: ${plural(path.depth, "ticket")} deep: ${path.tickets.map((n) => `#${n}`).join(" blocks ")}; proof tail ${plural(path.proofTail, "link")}.`,
  );
  for (const finding of [...report.cycles, ...report.findings]) {
    lines.push(`${finding.rule} #${finding.issue}: ${finding.message}`);
    lines.push(`  ${finding.fix}`);
  }
  if (report.cycles.length + report.findings.length === 0) {
    lines.push("No findings.");
  }
  return `${lines.join("\n")}\n`;
}

async function graphCheckRun(context: CommandContext): Promise<number> {
  const source = sourceOf(context);
  const issues = await issuesOf(context, source);
  const report = reportOf(
    source.kind === "feature" ? source.parent : null,
    issues,
  );
  context.deps.stdout(
    context.json ? `${JSON.stringify(report)}\n` : render(report),
  );
  return report.cycles.length + report.findings.length === 0 ? 0 : FAILED;
}

export const graphCheckCommand: Command = {
  summary:
    "Checks one feature's work graph: its critical path, each cycle and each finding",
  operand: "feature",
  options: { from: "string" },
  help: graphCheckHelp,
  run: graphCheckRun,
};
