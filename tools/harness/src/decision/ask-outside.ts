import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  parseVerdict,
  parseWriterMarker,
  type Verdict,
  type Writer,
} from "./markers.js";

// The outside-product check decision ask runs on a brief issue (ADR 0191, #2634). Behind its own harness flag,
// which is off until a person activates it in local: with it off, ask posts a brief's question as it did before.

/** The harness flag that makes decision ask refuse a brief with no counted outside-product verdict. */
export const ASK_OUTSIDE_FLAG = "decision-ask-outside-product";

const ENVIRONMENT = "local";

/** A comment on a brief issue: its body, and its URL so a verdict on it can be linked. */
export interface BriefComment {
  readonly body: string;
  readonly url: string;
}

/** A brief issue as GitHub holds it: its body, and its comments in order, which hold the verdicts. */
export interface IssueRead {
  readonly body: string;
  readonly comments: readonly BriefComment[];
}

/**
 * A counter-argument the ask comment quotes: which verdict it came from (the outside-product one, or the in-product
 * one that differs from it), the challenger session that gave the verdict, the verdict comment's URL, and the text.
 */
export interface Quote {
  readonly perspective: "outside-product" | "in-product";
  readonly session: string;
  readonly url: string;
  readonly counterArgument: string;
}

/** A readable verdict on a brief, from a session other than its author, with the comment that holds it. */
interface CountedVerdict {
  readonly url: string;
  readonly writer: Writer;
  readonly verdict: Verdict;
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
 * The readable verdicts on a brief from a session other than its author, in comment order, each with its
 * comment's URL. undefined when the issue carries no writer marker, since it is no brief. A verdict counts only
 * when it names this brief's number and is not from the brief's own session; whether the challenger was outside
 * the product is the caller's test.
 */
function verdictsOn(
  brief: IssueRead,
  number: number,
): readonly CountedVerdict[] | undefined {
  const author = parseWriterMarker(brief.body);
  if (author === undefined) {
    return undefined;
  }
  const verdicts: CountedVerdict[] = [];
  for (const comment of brief.comments) {
    const read = parseVerdict(comment.body);
    if (
      read !== undefined &&
      read.verdict.brief === number &&
      read.writer.session !== author.session
    ) {
      verdicts.push({
        url: comment.url,
        writer: read.writer,
        verdict: read.verdict,
      });
    }
  }
  return verdicts;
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
  const verdicts = verdictsOn(brief, number);
  if (
    verdicts === undefined ||
    verdicts.some((v) => v.verdict.outsideProduct)
  ) {
    return undefined;
  }
  return `Brief #${number} has no counted outside-product verdict, so the question is not posted. Have a challenger outside the product give its verdict with \`harness decision post verdict --outside-product --issue ${number} < verdict.md\`, naming its strongest counter-argument, then rerun this ask.`;
}

/** The quote of one counted verdict, from the perspective the caller names. */
function quoteOf(
  perspective: Quote["perspective"],
  counted: CountedVerdict,
): Quote {
  return {
    perspective,
    session: counted.writer.session,
    url: counted.url,
    counterArgument: counted.verdict.counterArgument,
  };
}

/**
 * The counter-arguments the ask comment quotes for a brief: the first counted outside-product verdict's, and the
 * first in-product verdict's (one that is not from outside the product) when its counter-argument differs from
 * that one. Empty when the issue is no brief or has no readable verdict from another session. The ask calls it
 * only once outsideProductRefusal has passed, so the outside-product quote is there.
 */
export function counterArgumentsOf(
  brief: IssueRead,
  number: number,
): readonly Quote[] {
  const verdicts = verdictsOn(brief, number) ?? [];
  const outside = verdicts.find((v) => v.verdict.outsideProduct);
  const inProduct = verdicts.find((v) => !v.verdict.outsideProduct);
  const quotes: Quote[] = [];
  if (outside !== undefined) {
    quotes.push(quoteOf("outside-product", outside));
  }
  if (
    inProduct !== undefined &&
    inProduct.verdict.counterArgument !== outside?.verdict.counterArgument
  ) {
    quotes.push(quoteOf("in-product", inProduct));
  }
  return quotes;
}
