// The owner question (ADR 0120): a pane's reserved question, posted at once on the idea's issue under
// the sender line with an existing label, and recorded as decision.routed to the owner. Consent for a
// destructive command is never routed here; it stays inline with its gate.
import type { DecisionRouteSignal } from "../ledger/index.js";
import { signedBody } from "../sender/index.js";
import {
  CATEGORY_NAME,
  checkTarget,
  DECISION_FLAG,
  DecisionError,
  type DecisionTarget,
  type IssueTarget,
} from "./decision.js";
import {
  counterArgumentsOf,
  outsideProductRefusal,
  type IssueRead,
  type Quote,
} from "./ask-outside.js";
import {
  researchRefusal,
  triedQuoteOf,
  type TriedQuote,
} from "./ask-research.js";
import { classify } from "./classify.js";
import { reservedCategory } from "./reserved.js";

/** The existing label that puts the issue in the owner's queue (docs/agents/triage-labels.md). */
export const ASK_LABEL = "needs-info";

export interface AskInput {
  /** The idea the question is about, as the pane names it; exactly one of idea and issue is given. */
  readonly idea?: string;
  /** A plain ticket's issue number, for a ticket that has no idea record. */
  readonly issue?: string;
  /** The category the asking pane declared. */
  readonly category: string;
  readonly question: string;
  /** What the pane would do if the question were answered yes. */
  readonly action: string;
}

export interface AskPorts {
  /** The spawn environment the sender line is read from. */
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly flagOn: () => Promise<boolean>;
  readonly target: (idea: string) => Promise<DecisionTarget>;
  /** Resolves a plain ticket's issue number to the repository it is in. */
  readonly issue: (number: string) => Promise<IssueTarget>;
  /** Whether decision-research-first is on; off, the brief's research is not checked and nothing is quoted from it. */
  readonly researchFirstOn: () => Promise<boolean>;
  /** Whether decision-ask-outside-product is on; off, the issue is not read and the question posts as before. */
  readonly outsideProductOn: () => Promise<boolean>;
  /** Reads the target issue's body and each comment's body and URL, which hold a brief and its verdicts. Read only while the check is on. */
  readonly read: (target: IssueTarget) => Promise<IssueRead>;
  /** Adds the label to the issue. */
  readonly label: (target: IssueTarget, label: string) => Promise<void>;
  /** Posts the comment and returns its URL. */
  readonly post: (target: IssueTarget, body: string) => Promise<string>;
  /**
   * Records decision.routed: the idea, the category, the route, the signal, and the issue number
   * and posting pane that let the stall check exempt the pane (#854); never the text.
   */
  readonly record: (event: {
    idea?: string;
    label: string;
    route: "owner";
    signal: DecisionRouteSignal;
    number: number;
    pane?: string;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
}

export interface Asked {
  /** Absent when the question was asked on a plain ticket. */
  readonly idea?: string;
  readonly category: string;
  readonly issue: string;
  readonly commentUrl: string;
  readonly signal: DecisionRouteSignal;
}

function checked(input: AskInput): void {
  checkTarget(input);
  if (!CATEGORY_NAME.test(input.category)) {
    throw new DecisionError(
      `--category "${input.category}" is not a category name: use lowercase letters, digits and "-", starting with a letter, such as "naming".`,
    );
  }
  for (const field of ["question", "action"] as const) {
    if (input[field].trim() === "") {
      throw new DecisionError(
        `--${field} is empty; say what is asked and what the pane would do.`,
      );
    }
  }
}

/** What the comment quotes from the brief: its five tried lines, and its counter-arguments. */
interface BriefQuotes {
  readonly tried: TriedQuote | undefined;
  readonly quotes: readonly Quote[];
}

/**
 * What the comment quotes from the brief. The brief is read once, and only while a check is on: with
 * decision-research-first on, a brief with no research is refused, and its five tried lines are quoted; with
 * decision-ask-outside-product on, a brief with no counted outside-product verdict is refused, and its
 * counter-arguments are quoted. With both off nothing is read, and nothing is quoted.
 */
async function briefQuotesFor(
  ports: AskPorts,
  target: IssueTarget,
): Promise<BriefQuotes> {
  const researchOn = await ports.researchFirstOn();
  const outsideOn = await ports.outsideProductOn();
  if (!researchOn && !outsideOn) {
    return { tried: undefined, quotes: [] };
  }
  const brief = await ports.read(target);
  const number = Number(target.number);
  let tried: TriedQuote | undefined;
  if (researchOn) {
    const refusal = researchRefusal(brief, number);
    if (refusal !== undefined) {
      throw new DecisionError(refusal);
    }
    tried = triedQuoteOf(brief);
  }
  if (!outsideOn) {
    return { tried, quotes: [] };
  }
  const refusal = outsideProductRefusal(brief, number);
  if (refusal !== undefined) {
    throw new DecisionError(refusal);
  }
  return { tried, quotes: counterArgumentsOf(brief, number) };
}

/**
 * The comment's text: the question and the proposed action, then the five tried lines under What was tried (with
 * decision-research-first on), then each counter-argument quoted under the verdict it came from (its challenger
 * session and verdict link), then the line asking for a plain comment. With nothing to quote, it is the question
 * as it was posted before.
 */
function questionText(input: AskInput, brief: BriefQuotes): string {
  return [
    `Question for the owner (${input.category}): ${input.question}`,
    `Proposed action: ${input.action}`,
    ...(brief.tried === undefined ? [] : [triedBlock(brief.tried)]),
    ...brief.quotes.map(quoteBlock),
    "Answer with a plain comment on this issue.",
  ].join("\n\n");
}

/** The five tried lines as the researcher wrote them, each after `> `, under a heading that names the researcher's session. */
function triedBlock(quote: TriedQuote): string {
  const { tried } = quote;
  const lines = [
    `flag: ${tried.flag}`,
    `split: ${tried.split}`,
    `staged: ${tried.staged}`,
    `alternative: ${tried.alternative}`,
    `first step: ${tried.firstStep}`,
  ];
  const heading = `What was tried to make it reversible (researcher session ${quote.session}):`;
  return [heading, ...lines.map((line) => `> ${line}`)].join("\n");
}

/** One counter-argument as a heading naming its verdict, then the text quoted line by line, blank lines included. */
function quoteBlock(quote: Quote): string {
  const verdict =
    quote.perspective === "outside-product" ? "outside-product" : "in-product";
  const heading = `Strongest counter-argument from the ${verdict} verdict (challenger session ${quote.session}, ${quote.url}):`;
  const lines = quote.counterArgument
    .split("\n")
    .map((line) => (line === "" ? ">" : `> ${line}`));
  return [heading, ...lines].join("\n");
}

/**
 * Posts one reserved question on the idea's issue, or a plain ticket's issue, and records decision.routed to the
 * owner. Refused with nothing posted while the flag is off, for an invalid input (exactly one of idea and issue),
 * for a consent prompt (a destructive action), for a question the advisor decides, for a brief with no counted
 * outside-product verdict while decision-ask-outside-product is on, for a brief no researcher wrote or whose
 * reversibility lacks its five lines while decision-research-first is on, and when the sender line cannot
 * be written. The label goes on before the comment, so a refused comment leaves no label behind.
 */
export async function askOwner(
  ports: AskPorts,
  input: AskInput,
): Promise<Asked> {
  if (!(await ports.flagOn())) {
    throw new DecisionError(
      `The ${DECISION_FLAG} flag is off, so no question is posted. Ask the owner on the issue; it is turned on only with \`harness flag activate ${DECISION_FLAG}\`.`,
    );
  }
  checked(input);
  if (reservedCategory(input.action) === "destruction") {
    throw new DecisionError(
      "The action is a destructive command, and consent for a destructive command is never routed (ADR 0120): it stays inline with its gate. Stop and report it; post nothing.",
    );
  }
  const routed = classify({
    category: input.category,
    question: input.question,
    action: input.action,
  });
  if (routed.route !== "owner") {
    throw new DecisionError(
      `The question is the advisor's, so it is not posted (signal: ${routed.signal}). Record its decision with \`harness decision make\` instead.`,
    );
  }
  const target: IssueTarget & { readonly idea?: string } =
    (input.issue ?? "").trim() !== ""
      ? await ports.issue((input.issue ?? "").trim())
      : await ports.target((input.idea ?? "").trim());
  const brief = await briefQuotesFor(ports, target);
  const signed = signedBody(
    ports.env,
    "decision ask",
    questionText(input, brief),
  );
  if ("error" in signed) {
    throw new DecisionError(signed.error);
  }
  await ports.label(target, ASK_LABEL);
  const commentUrl = await ports.post(target, signed.body);
  const recorded = await ports.record({
    ...(target.idea === undefined ? {} : { idea: target.idea }),
    label: input.category,
    route: "owner",
    signal: routed.signal,
    number: Number(target.number),
  });
  if (!recorded.ok) {
    throw new DecisionError(
      `The question was posted at ${commentUrl}, but its route was not recorded: ${recorded.message} Do not ask the owner again.`,
    );
  }
  return {
    ...(target.idea === undefined ? {} : { idea: target.idea }),
    category: input.category,
    issue: `https://github.com/${target.repo}/issues/${target.number}`,
    commentUrl,
    signal: routed.signal,
  };
}
