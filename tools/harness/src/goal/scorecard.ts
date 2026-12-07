import {
  goalNumbers,
  hardLimitQuestions,
  loopIdeas,
  type GoalFacts,
  type GoalNumbers,
  type GoalWindow,
  type LoopIdeas,
  type OpenQuestion,
  type Question,
} from "./goal-metrics.js";

export const SCORECARD_BLOCK = "loop-scorecard";

const BASELINE_MARKER = "<!-- loop-scorecard-baseline ";
const BASELINE_LINE = /^<!-- loop-scorecard-baseline (.*) -->\r?$/m;
const WEEK_DAYS = 7;
const BASELINE_WEEKS = 2;
const DAY_MS = 86_400_000;
const OWNER_INTERRUPT_TARGET = 3;
const TITLE_LIMIT = 80;

export class ScorecardError extends Error {}

export interface ScorecardSource {
  readonly facts: GoalFacts;
  readonly open: readonly OpenQuestion[];
  readonly harnessIdeas: ReadonlySet<string>;
  readonly skippedLines: number;
}

export interface Baseline extends GoalWindow {
  readonly productOutcomesPerWeek: number;
  readonly ownerInterruptsPerWeek: number;
  readonly factoryShare: number | null;
}

export interface Scorecard extends GoalNumbers {
  readonly asOf: string;
  readonly window: GoalWindow;
  readonly ideas: LoopIdeas;
  readonly hardLimitQuestions: Question[];
  readonly baseline: Baseline;
  readonly skippedLines: number;
}

function lastDays(now: Date, days: number): GoalWindow {
  return {
    from: new Date(now.getTime() - days * DAY_MS).toISOString(),
    to: now.toISOString(),
  };
}

function isBaseline(value: unknown): value is Baseline {
  const fields = value as Partial<Record<keyof Baseline, unknown>> | null;
  return (
    typeof fields?.from === "string" &&
    typeof fields.to === "string" &&
    typeof fields.productOutcomesPerWeek === "number" &&
    typeof fields.ownerInterruptsPerWeek === "number" &&
    (fields.factoryShare === null || typeof fields.factoryShare === "number")
  );
}

function parsed(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

function recordedBaseline(body: string): Baseline | undefined {
  if (!body.includes(BASELINE_MARKER)) {
    return undefined;
  }
  const value = parsed(BASELINE_LINE.exec(body)?.[1] ?? "");
  if (!isBaseline(value)) {
    throw new ScorecardError(
      "The owner-items issue holds a loop-scorecard-baseline line that cannot be read, so nothing was written. Restore that line from the issue body's edit history, then rerun.",
    );
  }
  return value;
}

function measuredBaseline(source: ScorecardSource, now: Date): Baseline {
  const window = lastDays(now, BASELINE_WEEKS * WEEK_DAYS);
  const numbers = goalNumbers(source.facts, window);
  return {
    ...window,
    productOutcomesPerWeek: numbers.productOutcomes / BASELINE_WEEKS,
    ownerInterruptsPerWeek: numbers.ownerInterrupts / BASELINE_WEEKS,
    factoryShare: numbers.factoryShare.share,
  };
}

export function scorecardOf(
  source: ScorecardSource,
  body: string,
  now: Date,
): Scorecard {
  const window = lastDays(now, WEEK_DAYS);
  return {
    asOf: now.toISOString(),
    window,
    ...goalNumbers(source.facts, window),
    ideas: loopIdeas(source.facts.events, source.harnessIdeas, window),
    hardLimitQuestions: hardLimitQuestions(source.open),
    skippedLines: source.skippedLines,
    baseline: recordedBaseline(body) ?? measuredBaseline(source, now),
  };
}

const percent = (share: number | null) =>
  share === null ? "no work" : `${Math.round(share * 100)}%`;

const cut = (title: string) =>
  title.length <= TITLE_LIMIT ? title : `${title.slice(0, TITLE_LIMIT - 1)}…`;

const ZERO_WIDTH = String.fromCharCode(0x200b);

export const inert = (title: string) =>
  cut(title)
    .replaceAll("@", `@${ZERO_WIDTH}`)
    .replaceAll("<!--", `<!${ZERO_WIDTH}--`);

const listed = (ids: readonly string[]) =>
  ids.length === 0 ? "none" : ids.join(", ");

function render(card: Scorecard, questions: readonly string[]): string {
  const { baseline, factoryShare, ideas } = card;
  const count = card.hardLimitQuestions.length;
  return [
    `Loop scorecard for ${card.window.from.slice(0, 10)} to ${card.asOf.slice(0, 10)}`,
    `- Product outcomes closed: ${card.productOutcomes} (baseline ${baseline.productOutcomesPerWeek} a week)`,
    `- Owner interrupts: ${card.ownerInterrupts}, target at most ${OWNER_INTERRUPT_TARGET} (baseline ${baseline.ownerInterruptsPerWeek} a week)`,
    `- Factory share of work in flight: ${percent(factoryShare.share)} (${factoryShare.factory} of ${factoryShare.inFlight}), limit ${percent(factoryShare.limit)} (baseline ${percent(baseline.factoryShare)})`,
    `- Loop ideas kept: ${listed(ideas.kept)}; reverted: ${listed(ideas.reverted)}`,
    `- Open hard-limit questions: ${count === 0 ? "none" : count}`,
    ...questions,
    ...(card.skippedLines === 0
      ? []
      : [`- Ledger lines skipped as malformed: ${card.skippedLines}`]),
    `Baseline measured from ${baseline.from.slice(0, 10)} to ${baseline.to.slice(0, 10)}.`,
    `${BASELINE_MARKER}${JSON.stringify(baseline)} -->`,
  ].join("\n");
}

export function renderScorecard(card: Scorecard): string {
  return render(
    card,
    card.hardLimitQuestions.map(
      ({ issue, title }) => `  - #${issue} ${inert(title)}`,
    ),
  );
}

export function shorterScorecard(card: Scorecard): string {
  const numbers = card.hardLimitQuestions.map(({ issue }) => `#${issue}`);
  return render(
    card,
    numbers.length === 0 ? [] : [`  - ${numbers.join(", ")}`],
  );
}
