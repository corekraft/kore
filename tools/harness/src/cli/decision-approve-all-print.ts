// What `decision approve-all` prints (plan 18, #2260): one JSON object under --json, else a header per approve all and
// a line per decision it acted on. An approve all that could not be read is printed with its next step and skipped.
// Beside the command file, so that file stays within the line budget.
import type { CommandContext } from "../runtime/index.js";
import { lineOf, type Reported } from "./decision-answer-lines.js";

/** One approve all as the command reports it: its time, the decisions its inbox listed, and what became of them. */
export interface Approval {
  readonly at: string;
  readonly listed: readonly number[];
  /** Listed decisions no longer open, so skipped without being read. */
  readonly closed: readonly number[];
  /** Decisions with nothing to act on (no brief), counted without a line. */
  readonly skipped: number;
  readonly answers: readonly Reported[];
  /** Why this approve all could not be read at its time and was skipped, with the next step; null when it was resolved. */
  readonly unresolved: string | null;
}

/** The issue numbers as #n, in the order given, or none when there are none. */
function refsOf(numbers: readonly number[]): string {
  return numbers.length === 0
    ? "none"
    : numbers.map((number) => `#${number}`).join(", ");
}

/** Prints the approve alls. Under --json, the whole result is one object on stdout, and nothing else is written. */
export function printApprovals(
  context: CommandContext,
  dryRun: boolean,
  approvals: readonly Approval[],
): void {
  const { deps, json } = context;
  if (json) {
    deps.stdout(`${JSON.stringify({ dryRun, approvals })}\n`);
    return;
  }
  if (approvals.length === 0) {
    deps.stdout("No untagged approve all on #1923 to act on.\n");
  }
  for (const approval of approvals) {
    if (approval.unresolved !== null) {
      deps.stderr(`${approval.unresolved}\n`);
      continue;
    }
    deps.stdout(
      `Approve all at ${approval.at}: listed ${refsOf(approval.listed)}; no longer open, skipped ${refsOf(approval.closed)}.\n`,
    );
    for (const report of approval.answers) {
      deps[report.outcome === "refused" ? "stderr" : "stdout"](
        `${lineOf(report)}\n`,
      );
    }
  }
}
