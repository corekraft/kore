import type { MissingField } from "./brief.js";

/**
 * The decision inbox block (plan 18, ADR 0191): the open owner decisions. One-way decisions come
 * first, by unblock count; then two-way decisions by their default date; then the incomplete briefs,
 * listed as such and never dropped. Pure: it takes typed rows and the day ages count to, and returns
 * text; it reads no GitHub, no ledger and no clock.
 */

/**
 * The strongest counter-argument on a decision's current brief digest: the newest verdict's, or none when no
 * challenger has given one. The link is the verdict comment's URL, or the issue's when that comment has none.
 */
export type Counter =
  | { readonly kind: "none" }
  | {
      readonly kind: "verdict";
      /** The counter-argument as the verdict wrote it, which may run over several lines. */
      readonly counterArgument: string;
      /** Whether the challenger was outside the product; otherwise it was in the product. */
      readonly outsideProduct: boolean;
      readonly url: string;
    };

/** One open decision, or an issue whose brief is still incomplete. */
export type InboxItem =
  | {
      readonly route: "one-way";
      /** The decision's issue number; shown as a GitHub reference. */
      readonly issue: number;
      readonly title: string;
      /** The day the decision was opened, as YYYY-MM-DD. */
      readonly opened: string;
      /** How many issues the decision unblocks. */
      readonly unblocks: number;
      readonly counter: Counter;
    }
  | {
      readonly route: "two-way";
      readonly issue: number;
      readonly title: string;
      readonly opened: string;
      /** The day the default takes effect on silence, as YYYY-MM-DD. */
      readonly defaultDate: string;
      readonly counter: Counter;
    }
  | {
      readonly route: "incomplete";
      readonly issue: number;
      readonly title: string;
      readonly opened: string;
      /** Each field the brief still lacks, with what is wrong and how to fix it. */
      readonly missing: readonly MissingField[];
    };

export interface InboxInput {
  /** The day ages are counted to, as YYYY-MM-DD. */
  readonly today: string;
  readonly items: readonly InboxItem[];
  /** Whether decision-inbox-counter is on; with it on each row shows its counter-argument line (#2636). */
  readonly counterOn: boolean;
}

type OneWay = Extract<InboxItem, { route: "one-way" }>;
type TwoWay = Extract<InboxItem, { route: "two-way" }>;
type Incomplete = Extract<InboxItem, { route: "incomplete" }>;

const DAY_MS = 86_400_000;
/** The longest counter-argument line: a longer one is cut to 119 characters and an ellipsis. */
const CUT_AT = 120;

const EMPTY = "Decision inbox: no decision waits on the owner.";
const NO_COUNTER = "  Counter-argument: no challenger verdict yet";

/** A plain text order that reads the same on every machine. */
function byText(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

/** The oldest decision first, then the lower issue number. */
function byOldest(
  a: { readonly opened: string; readonly issue: number },
  b: { readonly opened: string; readonly issue: number },
): number {
  return byText(a.opened, b.opened) || a.issue - b.issue;
}

function ageOf(today: string, opened: string): string {
  const count = Math.round((Date.parse(today) - Date.parse(opened)) / DAY_MS);
  return `${count} ${count === 1 ? "day" : "days"}`;
}

/** The counter-argument as one line: every run of whitespace, newlines included, is one space, and a longer line is cut. */
function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > CUT_AT ? `${flat.slice(0, CUT_AT - 1)}…` : flat;
}

/** The counter line under a row: the counter-argument with its challenger kind and link, or that no verdict says it yet. */
function counterLine(counter: Counter): string {
  if (counter.kind === "none") {
    return NO_COUNTER;
  }
  const challenger = counter.outsideProduct
    ? "an outside-product challenger"
    : "an in-product challenger";
  return `  Counter-argument raised by ${challenger}: ${oneLine(counter.counterArgument)} ${counter.url}`;
}

function oneWayLines(
  item: OneWay,
  today: string,
  counterOn: boolean,
): string[] {
  return [
    `- #${item.issue} ${item.title}; unblocks ${item.unblocks}; opened ${item.opened}; age ${ageOf(today, item.opened)}`,
    ...(counterOn ? [counterLine(item.counter)] : []),
  ];
}

function twoWayLines(
  item: TwoWay,
  today: string,
  counterOn: boolean,
): string[] {
  return [
    `- #${item.issue} ${item.title}; opened ${item.opened}; age ${ageOf(today, item.opened)}; default ${item.defaultDate}`,
    ...(counterOn ? [counterLine(item.counter)] : []),
  ];
}

/** An incomplete row always says no challenger verdict yet, since no verdict can match a brief that does not parse. */
function incompleteLines(
  item: Incomplete,
  today: string,
  counterOn: boolean,
): string[] {
  return [
    `- #${item.issue} ${item.title}; opened ${item.opened}; age ${ageOf(today, item.opened)}`,
    ...(counterOn ? [NO_COUNTER] : []),
    ...item.missing.map((missing) => `  - ${missing.field}: ${missing.reason}`),
  ];
}

/**
 * The inbox as text: a header with the counts, then each non-empty group. One line when nothing
 * waits on the owner.
 */
export function renderInbox(input: InboxInput): string {
  const { today, counterOn } = input;
  if (input.items.length === 0) {
    return EMPTY;
  }
  const oneWay = input.items
    .filter((item): item is OneWay => item.route === "one-way")
    .sort((a, b) => b.unblocks - a.unblocks || byOldest(a, b));
  const twoWay = input.items
    .filter((item): item is TwoWay => item.route === "two-way")
    .sort((a, b) => byText(a.defaultDate, b.defaultDate) || byOldest(a, b));
  const incomplete = input.items
    .filter((item): item is Incomplete => item.route === "incomplete")
    .sort(byOldest);

  const lines = [
    `Decision inbox as of ${today}: one-way ${oneWay.length}, two-way ${twoWay.length}, incomplete ${incomplete.length}`,
  ];
  if (oneWay.length > 0) {
    lines.push(
      "One-way, by unblock count:",
      ...oneWay.flatMap((item) => oneWayLines(item, today, counterOn)),
    );
  }
  if (twoWay.length > 0) {
    lines.push(
      "Two-way, by default date:",
      ...twoWay.flatMap((item) => twoWayLines(item, today, counterOn)),
    );
  }
  if (incomplete.length > 0) {
    lines.push(
      "Incomplete briefs, listed so they can be fixed:",
      ...incomplete.flatMap((item) => incompleteLines(item, today, counterOn)),
    );
  }
  return lines.join("\n");
}
