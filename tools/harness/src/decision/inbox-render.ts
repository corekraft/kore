import type { MissingField } from "./brief.js";

/**
 * The decision inbox block (plan 18, ADR 0191): the open owner decisions. One-way decisions come
 * first, by unblock count; then two-way decisions by their default date; then the incomplete briefs,
 * listed as such and never dropped. Pure: it takes typed rows and the day ages count to, and returns
 * text; it reads no GitHub, no ledger and no clock.
 */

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
    }
  | {
      readonly route: "two-way";
      readonly issue: number;
      readonly title: string;
      readonly opened: string;
      /** The day the default takes effect on silence, as YYYY-MM-DD. */
      readonly defaultDate: string;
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
}

type OneWay = Extract<InboxItem, { route: "one-way" }>;
type TwoWay = Extract<InboxItem, { route: "two-way" }>;
type Incomplete = Extract<InboxItem, { route: "incomplete" }>;

const DAY_MS = 86_400_000;

const EMPTY = "Decision inbox: no decision waits on the owner.";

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

function oneWayLine(item: OneWay, today: string): string {
  return `- #${item.issue} ${item.title}; unblocks ${item.unblocks}; opened ${item.opened}; age ${ageOf(today, item.opened)}`;
}

function twoWayLine(item: TwoWay, today: string): string {
  return `- #${item.issue} ${item.title}; opened ${item.opened}; age ${ageOf(today, item.opened)}; default ${item.defaultDate}`;
}

function incompleteLines(item: Incomplete, today: string): string[] {
  return [
    `- #${item.issue} ${item.title}; opened ${item.opened}; age ${ageOf(today, item.opened)}`,
    ...item.missing.map((missing) => `  - ${missing.field}: ${missing.reason}`),
  ];
}

/**
 * The inbox as text: a header with the counts, then each non-empty group. One line when nothing
 * waits on the owner.
 */
export function renderInbox(input: InboxInput): string {
  const { today } = input;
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
      ...oneWay.map((item) => oneWayLine(item, today)),
    );
  }
  if (twoWay.length > 0) {
    lines.push(
      "Two-way, by default date:",
      ...twoWay.map((item) => twoWayLine(item, today)),
    );
  }
  if (incomplete.length > 0) {
    lines.push(
      "Incomplete briefs, listed so they can be fixed:",
      ...incomplete.flatMap((item) => incompleteLines(item, today)),
    );
  }
  return lines.join("\n");
}
