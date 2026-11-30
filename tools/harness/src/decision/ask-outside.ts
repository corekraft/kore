import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { parseVerdict, parseWriterMarker } from "./markers.js";

// The outside-product check decision ask runs on a brief issue (ADR 0191, #2634). Behind its own harness flag,
// which is off until a person activates it in local: with it off, ask posts a brief's question as it did before.

/** The harness flag that makes decision ask refuse a brief with no counted outside-product verdict. */
export const ASK_OUTSIDE_FLAG = "decision-ask-outside-product";

const ENVIRONMENT = "local";

/** A brief issue as GitHub holds it: its body, and the bodies of its comments in order, which hold the verdicts. */
export interface IssueRead {
  readonly body: string;
  readonly comments: readonly string[];
}

/** Whether the local overlay turns the outside-product check on. No overlay means off; a malformed one throws a FlagError. */
export async function askOutsideProductOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[ASK_OUTSIDE_FLAG] === true;
}

/**
 * The refusal for a brief with no counted outside-product verdict, or undefined when the issue is
 * no brief (it carries no writer marker) or it has one. A verdict counts as the two-way check counts
 * it (two-way-check.ts): it reads, it names this brief's number, it is not from the brief's own session,
 * and the challenger was outside the product. A readable verdict always carries its strongest
 * counter-argument, so a counted one does too. The refusal names the command that gives one.
 */
export function outsideProductRefusal(
  brief: IssueRead,
  number: number,
): string | undefined {
  const author = parseWriterMarker(brief.body);
  if (author === undefined) {
    return undefined;
  }
  const counted = brief.comments.some((comment) => {
    const read = parseVerdict(comment);
    return (
      read !== undefined &&
      read.verdict.brief === number &&
      read.writer.session !== author.session &&
      read.verdict.outsideProduct
    );
  });
  if (counted) {
    return undefined;
  }
  return `Brief #${number} has no counted outside-product verdict, so the question is not posted. Have a challenger outside the product give its verdict with \`harness decision post verdict --outside-product --issue ${number} < verdict.md\`, naming its strongest counter-argument, then rerun this ask.`;
}
