// The report of `decision answer` (plan 18, #2256; reject, #2257): what the command reports for each
// decision it acted on, and the one text line each prints. Beside the command file, so that file stays
// within the line budget. Pure: it reads nothing and writes nothing.

/** How a decision closes: completed on its approved or chosen outcome, or not planned when the owner rejected it. */
export type ClosedAs = "completed" | "not planned";

/** What the command reports for one decision it acted on. A refusal names what is wrong and closes nothing. */
export type Reported =
  | {
      readonly issue: number;
      readonly outcome: "closed";
      readonly closedAs: ClosedAs;
      readonly comment: string | null;
      readonly commentUrl: string | null;
      readonly dependents: readonly number[];
      readonly ready: readonly number[];
      readonly triaged: readonly number[];
    }
  | {
      readonly issue: number;
      readonly outcome: "would-close";
      readonly closedAs: ClosedAs;
      readonly comment: string | null;
      readonly dependents: readonly number[];
      readonly ready: readonly number[];
      readonly triaged: readonly number[];
    }
  | {
      readonly issue: number;
      readonly outcome: "labelled";
      readonly message: string;
      readonly add: readonly string[];
      readonly remove: readonly string[];
      readonly commentUrl: string | null;
    }
  | {
      readonly issue: number;
      readonly outcome: "would-label";
      readonly add: readonly string[];
      readonly remove: readonly string[];
      readonly comment: string | null;
      readonly note: string | null;
    }
  | {
      readonly issue: number;
      readonly outcome: "not-handled";
      readonly message: string;
    }
  | {
      readonly issue: number;
      readonly outcome: "refused";
      readonly reason: string;
    };

/** The decision's number in a line, with why it closed when that is not completed: a reject is not planned. */
function headOf(issue: number, closedAs: ClosedAs): string {
  return closedAs === "completed" ? `#${issue}` : `#${issue} as not planned`;
}

/** The line that names the direct dependents a reject sent to triage; empty when it sent none. */
function triageOf(triaged: readonly number[]): string {
  return triaged.length === 0
    ? ""
    : `\nSent to triage: ${triaged.map((number) => `#${number}`).join(", ")}.`;
}

/** The labels a dry run would change, named as the change it would make: nothing is labelled, so no line says it is. */
function wouldLabelOf(
  issue: number,
  add: readonly string[],
  remove: readonly string[],
): string {
  const changes = [
    ...add.map((label) => `add ${label}`),
    ...remove.map((label) => `remove ${label}`),
  ];
  return changes.length === 0
    ? `Would label #${issue}: no label changes.`
    : `Would label #${issue}: ${changes.join(", ")}.`;
}

/** The one line a reported decision prints in text: the close it made, or the reason it did not act. */
export function lineOf(report: Reported): string {
  if (report.outcome === "closed") {
    const where =
      report.commentUrl ?? "already answered, so nothing new was posted.";
    return `Closed ${headOf(report.issue, report.closedAs)}: ${where}${triageOf(report.triaged)}`;
  }
  if (report.outcome === "would-close") {
    return report.comment === null
      ? `Would close ${headOf(report.issue, report.closedAs)}: already answered, so nothing would be posted.${triageOf(report.triaged)}`
      : `Would close ${headOf(report.issue, report.closedAs)}, posting:\n${report.comment}`;
  }
  if (report.outcome === "labelled") {
    return report.commentUrl === null
      ? report.message
      : `${report.message} ${report.commentUrl}`;
  }
  if (report.outcome === "would-label") {
    const line = `${wouldLabelOf(report.issue, report.add, report.remove)}${report.note === null ? "" : ` ${report.note}`}`;
    return report.comment === null
      ? line
      : `${line}\nWould post:\n${report.comment}`;
  }
  if (report.outcome === "not-handled") {
    return `#${report.issue}: ${report.message}`;
  }
  return `#${report.issue}: ${report.reason}`;
}
