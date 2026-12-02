// The report of `decision answer` (plan 18, #2256; reject, #2257; hold and question, #2258): what the command
// reports for each decision it acted on, and the one text line each prints. Beside the command file, so that file stays
// within the line budget. Pure: it reads nothing and writes nothing. Every report names each label the command
// adds or removes, in text and in --json: the decision's own (decision:paused, lifted by a close), and for a
// reject the labels its direct dependents get.

/** How a decision closes: completed on its approved or chosen outcome, or not planned when the owner rejected it. */
export type ClosedAs = "completed" | "not planned";

/** The labels a close changes: the decision's removed labels, and the labels each dependent sent to triage gets. */
interface CloseLabels {
  /** Removed from the decision: decision:paused, when the close lifts a paused decision's pause. */
  readonly remove: readonly string[];
  /** Added to each direct dependent a reject sent to triage: needs-triage, or none. */
  readonly triageAdd: readonly string[];
  /** Removed from each such dependent: ready-for-agent, or none. */
  readonly triageRemove: readonly string[];
}

/** What the command reports for one decision it acted on. A refusal names what is wrong and closes nothing. */
export type Reported =
  | {
      readonly issue: number;
      readonly outcome: "spawned" | "would-spawn";
      readonly name: string;
      readonly reason: string;
      /** Removed from the decision: decision:paused, when the spawn lifts a paused decision's pause before it starts (#2259). */
      readonly remove: readonly string[];
    }
  | {
      readonly issue: number;
      readonly outcome: "already-spawned";
      readonly name: string;
      readonly reason: string;
      /** The researcher's session has closed; it posted no reading, so the lead has to act. */
      readonly closed: boolean;
    }
  | ({
      readonly issue: number;
      readonly outcome: "closed";
      readonly closedAs: ClosedAs;
      readonly comment: string | null;
      readonly commentUrl: string | null;
      readonly dependents: readonly number[];
      readonly ready: readonly number[];
      readonly triaged: readonly number[];
    } & CloseLabels)
  | ({
      readonly issue: number;
      readonly outcome: "would-close";
      readonly closedAs: ClosedAs;
      readonly comment: string | null;
      readonly dependents: readonly number[];
      readonly ready: readonly number[];
      readonly triaged: readonly number[];
    } & CloseLabels)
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

/** Each label named with its change: added or removed, or would be, in a dry run. */
function changesOf(
  add: readonly string[],
  remove: readonly string[],
  dry: boolean,
): string {
  const added = dry ? "would be added" : "added";
  const removed = dry ? "would be removed" : "removed";
  return [
    ...add.map((label) => `${label} ${added}`),
    ...remove.map((label) => `${label} ${removed}`),
  ].join(", ");
}

/** The labels a close removes from the decision, named in parentheses after its number; empty when it removes none. */
function removedOf(remove: readonly string[], dry: boolean): string {
  return remove.length === 0 ? "" : ` (${changesOf([], remove, dry)})`;
}

/** The line that names the dependents a reject sent to triage and the labels each gets; empty when it sent none. */
function triageOf(
  report: CloseLabels & { readonly triaged: readonly number[] },
  dry: boolean,
): string {
  if (report.triaged.length === 0) {
    return "";
  }
  const sent = dry ? "Would send" : "Sent";
  const numbers = report.triaged.map((number) => `#${number}`).join(", ");
  return `\n${sent} to triage: ${numbers} (${changesOf(report.triageAdd, report.triageRemove, dry)}).`;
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

/** The sentence a spawn adds when it lifts a paused decision's pause, or would lift it in a dry run; empty when it lifts none. */
function liftedOf(remove: readonly string[], dry: boolean): string {
  if (remove.length === 0) {
    return "";
  }
  return dry
    ? ` Its pause would be lifted: ${changesOf([], remove, true)}.`
    : ` Its pause is lifted: ${changesOf([], remove, false)}.`;
}

/** The one line a reported decision prints in text: the close it made, or the reason it did not act. */
export function lineOf(report: Reported): string {
  if (report.outcome === "already-spawned") {
    return report.closed
      ? `Already spawned ${report.name} for #${report.issue}: its session has closed without posting a reading, so no researcher was started again. The lead has to act: read that session, and nothing closes until a reading is posted.`
      : `Already spawned ${report.name} for #${report.issue}: its session is still open, so no second researcher was started. Nothing closes until its reading is posted.`;
  }
  if (report.outcome === "spawned" || report.outcome === "would-spawn") {
    const dry = report.outcome === "would-spawn";
    const started = dry ? "Would spawn" : "Spawned";
    return `${started} ${report.name} to read back the owner's reply on #${report.issue}: it posts its reading with decision post reading, and nothing closes until then.${liftedOf(report.remove, dry)}`;
  }
  if (report.outcome === "closed") {
    const where =
      report.commentUrl ?? "already answered, so nothing new was posted.";
    return `Closed ${headOf(report.issue, report.closedAs)}${removedOf(report.remove, false)}: ${where}${triageOf(report, false)}`;
  }
  if (report.outcome === "would-close") {
    const head = `${headOf(report.issue, report.closedAs)}${removedOf(report.remove, true)}`;
    return report.comment === null
      ? `Would close ${head}: already answered, so nothing would be posted.${triageOf(report, true)}`
      : `Would close ${head}, posting:\n${report.comment}${triageOf(report, true)}`;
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
