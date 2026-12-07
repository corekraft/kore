import type { MissingField } from "./brief.js";

export type Counter =
  | { readonly kind: "none" }
  | {
      readonly kind: "verdict";
      readonly counterArgument: string;
      readonly outsideProduct: boolean;
      readonly url: string;
    };

export type InboxItem =
  | {
      readonly route: "one-way";
      readonly issue: number;
      readonly title: string;
      readonly opened: string;
      readonly unblocks: number;
      readonly counter: Counter;
      readonly page?: string;
    }
  | {
      readonly route: "two-way";
      readonly issue: number;
      readonly title: string;
      readonly opened: string;
      readonly defaultDate: string;
      readonly counter: Counter;
    }
  | {
      readonly route: "incomplete";
      readonly issue: number;
      readonly title: string;
      readonly opened: string;
      readonly missing: readonly MissingField[];
    };

export interface InboxInput {
  readonly today: string;
  readonly items: readonly InboxItem[];
  readonly counterOn: boolean;
  readonly titleCap?: number;
}

const SHORTER_TITLE_CAPS: readonly number[] = [160, 80, 40];

type OneWay = Extract<InboxItem, { route: "one-way" }>;
type TwoWay = Extract<InboxItem, { route: "two-way" }>;
type Incomplete = Extract<InboxItem, { route: "incomplete" }>;

const DAY_MS = 86_400_000;
const CUT_AT = 120;

const EMPTY = "Decision inbox: no decision waits on the owner.";
const NO_COUNTER = "  Counter-argument: no challenger verdict yet";

function byText(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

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

function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > CUT_AT ? `${flat.slice(0, CUT_AT - 1)}…` : flat;
}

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
    ...(item.page === undefined ? [] : [`  Decision page: ${item.page}`]),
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

function shownTitle(item: InboxItem, cap: number | undefined): string {
  if (cap === undefined || item.title.length <= cap) {
    return item.title;
  }
  const cut = `${item.title.slice(0, cap - 1).trimEnd()}… (full title on #${item.issue})`;
  return cut.length < item.title.length ? cut : item.title;
}

export function shorterInboxOf(input: Omit<InboxInput, "titleCap">): string[] {
  return SHORTER_TITLE_CAPS.map((titleCap) =>
    renderInbox({ ...input, titleCap }),
  );
}

interface Groups {
  readonly oneWay: readonly OneWay[];
  readonly twoWay: readonly TwoWay[];
  readonly incomplete: readonly Incomplete[];
}

function groupsOf(items: readonly InboxItem[]): Groups {
  return {
    oneWay: items
      .filter((item): item is OneWay => item.route === "one-way")
      .sort((a, b) => b.unblocks - a.unblocks || byOldest(a, b)),
    twoWay: items
      .filter((item): item is TwoWay => item.route === "two-way")
      .sort((a, b) => byText(a.defaultDate, b.defaultDate) || byOldest(a, b)),
    incomplete: items
      .filter((item): item is Incomplete => item.route === "incomplete")
      .sort(byOldest),
  };
}

function headerOf(today: string, groups: Groups): string {
  return `Decision inbox as of ${today}: one-way ${groups.oneWay.length}, two-way ${groups.twoWay.length}, incomplete ${groups.incomplete.length}`;
}

export function renderInbox(input: InboxInput): string {
  const { today, counterOn } = input;
  if (input.items.length === 0) {
    return EMPTY;
  }
  const items = input.items.map((item): InboxItem => ({
    ...item,
    title: shownTitle(item, input.titleCap),
  }));
  const groups = groupsOf(items);

  const lines = [headerOf(today, groups)];
  if (groups.oneWay.length > 0) {
    lines.push(
      "One-way, by unblock count:",
      ...groups.oneWay.flatMap((item) => oneWayLines(item, today, counterOn)),
    );
  }
  if (groups.twoWay.length > 0) {
    lines.push(
      "Two-way, by default date:",
      ...groups.twoWay.flatMap((item) => twoWayLines(item, today, counterOn)),
    );
  }
  if (groups.incomplete.length > 0) {
    lines.push(
      "Incomplete briefs, listed so they can be fixed:",
      ...groups.incomplete.flatMap((item) =>
        incompleteLines(item, today, counterOn),
      ),
    );
  }
  return lines.join("\n");
}

function numbersLine(rows: readonly { readonly issue: number }[]): string {
  return rows.map((row) => `#${row.issue}`).join(", ");
}

export function numbersInboxOf(input: Omit<InboxInput, "titleCap">): string {
  if (input.items.length === 0) {
    return EMPTY;
  }
  const groups = groupsOf(input.items);

  const lines = [headerOf(input.today, groups)];
  if (groups.oneWay.length > 0) {
    lines.push("One-way, by unblock count:", numbersLine(groups.oneWay));
  }
  if (groups.twoWay.length > 0) {
    lines.push("Two-way, by default date:", numbersLine(groups.twoWay));
  }
  if (groups.incomplete.length > 0) {
    lines.push(
      "Incomplete briefs, listed so they can be fixed:",
      numbersLine(groups.incomplete),
    );
  }
  return lines.join("\n");
}
