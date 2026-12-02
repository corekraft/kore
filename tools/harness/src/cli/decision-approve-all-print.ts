import type { CommandContext } from "../runtime/index.js";
import { lineOf, type Reported } from "./decision-answer-lines.js";

export interface Approval {
  readonly at: string;
  readonly listed: readonly number[];
  readonly closed: readonly number[];
  readonly skipped: number;
  readonly answers: readonly Reported[];
  readonly unresolved: string | null;
}

function refsOf(numbers: readonly number[]): string {
  return numbers.length === 0
    ? "none"
    : numbers.map((number) => `#${number}`).join(", ");
}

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
