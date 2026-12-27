import { matchedBy, parseBrief } from "../decision/index.js";
import { OWNER_ITEMS_ISSUE, type LedgerEvent } from "../ledger/index.js";

export const FACTORY_LABEL = "product-factory";
export const FACTORY_LIMIT = 0.3;

const NO_PRODUCT_LABEL = "product-none";
const PRODUCT_PREFIX = "product-";
const OUTCOME_PREFIX = "outcome:";

export interface GoalWindow {
  readonly from: string;
  readonly to: string;
}

export interface Labelled {
  readonly number: number;
  readonly labels: readonly string[];
}

export interface ClosedIssue extends Labelled {
  readonly closedAt: string;
  readonly stateReason: string;
}

export interface Raised {
  readonly number: number;
  readonly createdAt: string;
}

export interface GoalFacts {
  readonly decisions: readonly Raised[];
  readonly closed: readonly ClosedIssue[];
  readonly mergedLinks: ReadonlySet<number>;
  readonly events: readonly LedgerEvent[];
  readonly inFlight: readonly Labelled[];
}

export interface FactoryShare {
  readonly inFlight: number;
  readonly factory: number;
  readonly share: number | null;
  readonly limit: number;
}

export interface GoalNumbers {
  readonly productOutcomes: number;
  readonly ownerInterrupts: number;
  readonly factoryShare: FactoryShare;
}

export interface Question {
  readonly issue: number;
  readonly title: string;
}

export interface OpenQuestion extends Question {
  readonly body: string;
}

export interface LoopIdeas {
  readonly kept: string[];
  readonly reverted: string[];
}

function within(at: string, { from, to }: GoalWindow): boolean {
  const time = Date.parse(at);
  return time >= Date.parse(from) && time < Date.parse(to);
}

function isProductWork(labels: readonly string[]): boolean {
  const products = labels.filter((label) => label.startsWith(PRODUCT_PREFIX));
  return (
    !products.includes(FACTORY_LABEL) &&
    products.some((label) => label !== NO_PRODUCT_LABEL)
  );
}

export function productOutcomes(
  closed: readonly ClosedIssue[],
  mergedLinks: ReadonlySet<number>,
  events: readonly LedgerEvent[],
  window: GoalWindow,
): number[] {
  const recorded = new Set(
    events.filter((e) => e.kind === "outcome").map((e) => e.number),
  );
  return closed
    .filter(
      (issue) =>
        issue.stateReason === "COMPLETED" &&
        within(issue.closedAt, window) &&
        isProductWork(issue.labels) &&
        (mergedLinks.has(issue.number) ||
          recorded.has(issue.number) ||
          issue.labels.some((label) => label.startsWith(OUTCOME_PREFIX))),
    )
    .map((issue) => issue.number);
}

export function ownerInterrupts(
  decisions: readonly Raised[],
  events: readonly LedgerEvent[],
  window: GoalWindow,
): number {
  const advised = new Set(
    events.filter((e) => e.kind === "decision.made").map((e) => e.number),
  );
  const inWindow = events.filter((e) => within(e.occurredAt, window));
  const issues = new Set([
    ...decisions
      .filter(
        ({ number, createdAt }) =>
          number !== OWNER_ITEMS_ISSUE &&
          !advised.has(number) &&
          within(createdAt, window),
      )
      .map(({ number }) => number),
    ...inWindow
      .filter((e) => e.kind === "decision.routed" && e.route === "owner")
      .map((e) => e.number),
  ]);
  return issues.size + inWindow.filter((e) => e.kind === "owner.asked").length;
}

export function factoryShare(inFlight: readonly Labelled[]): FactoryShare {
  const factory = inFlight.filter((issue) =>
    issue.labels.includes(FACTORY_LABEL),
  ).length;
  return {
    inFlight: inFlight.length,
    factory,
    share: inFlight.length === 0 ? null : factory / inFlight.length,
    limit: FACTORY_LIMIT,
  };
}

export function goalNumbers(facts: GoalFacts, window: GoalWindow): GoalNumbers {
  return {
    productOutcomes: productOutcomes(
      facts.closed,
      facts.mergedLinks,
      facts.events,
      window,
    ).length,
    ownerInterrupts: ownerInterrupts(facts.decisions, facts.events, window),
    factoryShare: factoryShare(facts.inFlight),
  };
}

export function loopIdeas(
  events: readonly LedgerEvent[],
  harnessIdeas: ReadonlySet<string>,
  window: GoalWindow,
): LoopIdeas {
  const ideasOf = (matches: (event: LedgerEvent) => boolean) => [
    ...new Set(
      events
        .filter((e) => matches(e) && within(e.occurredAt, window))
        .flatMap((e) =>
          e.idea !== undefined && harnessIdeas.has(e.idea) ? [e.idea] : [],
        ),
    ),
  ];
  return {
    kept: ideasOf(
      (e) => e.kind === "outcome" && e.label === `${OUTCOME_PREFIX}confirmed`,
    ),
    reverted: ideasOf((e) => e.kind === "harness-change-reverted"),
  };
}

export function hardLimitQuestions(open: readonly OpenQuestion[]): Question[] {
  return open
    .filter(({ issue, title, body }) => {
      if (issue === OWNER_ITEMS_ISSUE) {
        return false;
      }
      const parsed = parseBrief(body);
      const hits =
        "missing" in parsed
          ? [matchedBy(`${title}\n${body}`, false)]
          : [
              matchedBy(parsed.brief.question, true),
              matchedBy(parsed.brief.recommendation, false),
            ];
      return hits.some((hit) => hit !== undefined);
    })
    .map(({ issue, title }) => ({ issue, title }))
    .sort((a, b) => a.issue - b.issue);
}
