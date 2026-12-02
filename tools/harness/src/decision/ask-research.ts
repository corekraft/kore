import type { IssueRead } from "./ask-outside.js";
import { BRIEF_FIELDS, parseBrief, type TriedReversibility } from "./brief.js";
import { parseWriterMarker } from "./markers.js";

const RESEARCHER = "researcher";

export interface TriedQuote {
  readonly session: string;
  readonly tried: TriedReversibility;
}

function headingOf(field: string): string {
  return BRIEF_FIELDS.find((entry) => entry.key === field)?.heading ?? field;
}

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
