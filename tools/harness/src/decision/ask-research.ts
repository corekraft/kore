// The research check decision ask runs on a brief issue (plan 18, #2471, slice 3). Behind decision-research-first,
// which is off by default: with it off, ask posts a brief's question as it did before, and these two functions are
// never called.
import type { IssueRead } from "./ask-outside.js";
import { BRIEF_FIELDS, parseBrief, type TriedReversibility } from "./brief.js";
import { parseWriterMarker } from "./markers.js";

/** The only role that writes a brief once decision-research-first is on (#2471, slice 2). */
const RESEARCHER = "researcher";

/** The five tried lines a question quotes, with the researcher session that wrote them. */
export interface TriedQuote {
  readonly session: string;
  readonly tried: TriedReversibility;
}

/** The heading a brief field is named by, from the form. */
function headingOf(field: string): string {
  return BRIEF_FIELDS.find((entry) => entry.key === field)?.heading ?? field;
}

/**
 * The refusal for a brief no researcher wrote, or whose reversibility section lacks one of its five lines,
 * or undefined when the issue is no brief (it carries no writer marker) or passes. The refusal names each
 * problem and says to send the brief back to the researcher.
 */
export function researchRefusal(
  brief: IssueRead,
  number: number,
): string | undefined {
  const writer = parseWriterMarker(brief.body);
  if (writer === undefined) {
    return undefined;
  }
  const problems: string[] = [];
  if (writer.role !== RESEARCHER) {
    problems.push(
      `it was written by role ${writer.role}, not researcher; a researcher spawned with \`harness session spawn\` must write it`,
    );
  }
  const parsed = parseBrief(brief.body, { researchFirst: true });
  if ("missing" in parsed) {
    for (const { field, reason } of parsed.missing) {
      problems.push(`${headingOf(field)}: ${reason}`);
    }
  }
  if (problems.length === 0) {
    return undefined;
  }
  return `Brief #${number} is not asked about, so nothing is labelled or posted: send it back to the researcher: ${problems.join("; ")}. Then rerun this ask.`;
}

/**
 * The five tried lines and the researcher session a brief's question quotes, or undefined when the issue is no
 * brief or its reversibility section does not carry them. Called only once researchRefusal has passed.
 */
export function triedQuoteOf(brief: IssueRead): TriedQuote | undefined {
  const writer = parseWriterMarker(brief.body);
  if (writer === undefined) {
    return undefined;
  }
  const parsed = parseBrief(brief.body, { researchFirst: true });
  if ("missing" in parsed || parsed.brief.tried === undefined) {
    return undefined;
  }
  return { session: writer.session, tried: parsed.brief.tried };
}
