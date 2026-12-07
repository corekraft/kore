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
import { pageRefusalOf, type PageState } from "./page-gate.js";
import { reservedCategory } from "./reserved.js";

export const ASK_LABEL = "needs-info";

export interface AskInput {
  readonly idea?: string;
  readonly issue?: string;
  readonly category: string;
  readonly question: string;
  readonly action: string;
}

export interface AskPorts {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly flagOn: () => Promise<boolean>;
  readonly target: (idea: string) => Promise<DecisionTarget>;
  readonly issue: (number: string) => Promise<IssueTarget>;
  readonly charterMatcherOn?: () => Promise<boolean>;
  readonly researchFirstOn: () => Promise<boolean>;
  readonly outsideProductOn: () => Promise<boolean>;
  readonly read: (target: IssueTarget) => Promise<IssueRead>;
  readonly label: (target: IssueTarget, label: string) => Promise<void>;
  readonly post: (target: IssueTarget, body: string) => Promise<string>;
  readonly page?: (target: IssueTarget) => Promise<PageState>;
  readonly pageGateOn?: () => Promise<boolean>;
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

async function refuseUnlessPaged(
  ports: AskPorts,
  target: IssueTarget,
): Promise<void> {
  const page = ports.page === undefined ? undefined : await ports.page(target);
  if (
    page === undefined ||
    page.state === "current" ||
    (await ports.pageGateOn?.()) !== true
  ) {
    return;
  }
  throw new DecisionError(pageRefusalOf(Number(target.number), page));
}

interface BriefQuotes {
  readonly tried: TriedQuote | undefined;
  readonly quotes: readonly Quote[];
}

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

function questionText(input: AskInput, brief: BriefQuotes): string {
  return [
    `Question for the owner (${input.category}): ${input.question}`,
    `Proposed action: ${input.action}`,
    ...(brief.tried === undefined ? [] : [triedBlock(brief.tried)]),
    ...brief.quotes.map(quoteBlock),
    "Answer with a plain comment on this issue.",
  ].join("\n\n");
}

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

function quoteBlock(quote: Quote): string {
  const verdict =
    quote.perspective === "outside-product" ? "outside-product" : "in-product";
  const heading = `Strongest counter-argument from the ${verdict} verdict (challenger session ${quote.session}, ${quote.url}):`;
  const lines = quote.counterArgument
    .split("\n")
    .map((line) => (line === "" ? ">" : `> ${line}`));
  return [heading, ...lines].join("\n");
}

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
  const charterOn = (await ports.charterMatcherOn?.()) === true;
  const routed = classify({
    ...(charterOn ? { charterOn } : {}),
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
  await refuseUnlessPaged(ports, target);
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
