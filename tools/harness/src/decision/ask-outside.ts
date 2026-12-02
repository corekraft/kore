import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import {
  parseVerdict,
  parseWriterMarker,
  type Verdict,
  type Writer,
} from "./markers.js";

export const ASK_OUTSIDE_FLAG = "decision-ask-outside-product";

const ENVIRONMENT = "local";

export interface BriefComment {
  readonly body: string;
  readonly url: string;
}

export interface IssueRead {
  readonly body: string;
  readonly comments: readonly BriefComment[];
}

export interface Quote {
  readonly perspective: "outside-product" | "in-product";
  readonly session: string;
  readonly url: string;
  readonly counterArgument: string;
}

interface CountedVerdict {
  readonly url: string;
  readonly writer: Writer;
  readonly verdict: Verdict;
}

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
