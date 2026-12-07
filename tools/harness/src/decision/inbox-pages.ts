import { OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import { parseBrief } from "./brief.js";
import type { InboxItem } from "./inbox-render.js";
import { heldByOwner } from "./inbox-route-gates.js";
import {
  inboxItemOf,
  type OpenDecision,
  type RouteFlags,
} from "./inbox-route.js";
import { pageLinkOf, type PageCheck, type PageStateOf } from "./page-gate.js";

export type { PageCheck, PageStateOf, RouteFlags };

export interface PageRead {
  readonly items: readonly InboxItem[];
  readonly checks: readonly PageCheck[];
  readonly withheld: readonly number[];
  readonly unreadable: readonly number[];
  readonly incomplete: readonly number[];
}

function linkedItemOf(item: InboxItem, page: PageCheck["page"]): InboxItem {
  if (
    item.route !== "one-way" ||
    (page.state !== "current" && page.state !== "stale")
  ) {
    return item;
  }
  return {
    ...item,
    page: pageLinkOf(item.issue),
    ...(page.state === "stale" ? { pageStale: true as const } : {}),
  };
}

function needsPage(item: InboxItem): boolean {
  if (item.issue === OWNER_ITEMS_ISSUE) {
    return false;
  }
  return (
    item.route === "one-way" ||
    (item.route === "incomplete" && item.held === true)
  );
}

export async function withPageStates(
  items: readonly InboxItem[],
  pageState: PageStateOf | undefined,
  enforce = false,
): Promise<PageRead> {
  const incomplete = items.flatMap((item) =>
    item.route === "incomplete" ? [item.issue] : [],
  );
  if (pageState === undefined) {
    return { items, checks: [], withheld: [], unreadable: [], incomplete };
  }
  const checks: PageCheck[] = [];
  const withheld: number[] = [];
  const unreadable: number[] = [];
  const read: InboxItem[] = [];
  for (const item of items) {
    if (!needsPage(item)) {
      read.push(item);
      continue;
    }
    const page = await pageState(item.issue);
    checks.push({ issue: item.issue, page });
    if (enforce && (page.state === "missing" || page.state === "stale")) {
      withheld.push(item.issue);
      continue;
    }
    if (enforce && page.state === "unknown") {
      unreadable.push(item.issue);
      continue;
    }
    read.push(linkedItemOf(item, page));
  }
  return { items: read, checks, withheld, unreadable, incomplete };
}

export async function boardItemsOf(
  open: readonly OpenDecision[],
  twoWayOn: boolean,
  flags: RouteFlags,
  pageState: PageStateOf | undefined,
  enforce = false,
): Promise<PageRead> {
  const held = new Set(
    open
      .filter((decision) => heldByOwner(decision))
      .map((decision) => decision.issue),
  );
  const routed = open
    .map((decision) => inboxItemOf(decision, twoWayOn, ...flags))
    .filter((item): item is InboxItem => item !== undefined)
    .map((item) =>
      item.route === "incomplete" && held.has(item.issue)
        ? { ...item, held: true as const }
        : item,
    );
  return withPageStates(routed, pageState, enforce);
}

export function withheldLineOf(numbers: readonly number[]): string | undefined {
  if (numbers.length === 0) {
    return undefined;
  }
  const list = numbers.map((issue) => `#${issue}`).join(", ");
  return `Withheld from the owner: ${list}. The factory must write their decision pages before they reach the owner.`;
}

export function unreadableLineOf(
  numbers: readonly number[],
): string | undefined {
  if (numbers.length === 0) {
    return undefined;
  }
  const list = numbers.map((issue) => `#${issue}`).join(", ");
  return `Withheld until its decision page can be read: ${list}. The cause is named on stderr; fix that read, then rerun harness decision inbox.`;
}

export function incompleteOf(items: readonly InboxItem[]): number[] {
  return items.flatMap((item) =>
    item.route === "incomplete" &&
    item.held !== true &&
    item.issue !== OWNER_ITEMS_ISSUE
      ? [item.issue]
      : [],
  );
}

export function incompleteLineOf(
  numbers: readonly number[],
): string | undefined {
  if (numbers.length === 0) {
    return undefined;
  }
  const list = numbers.map((issue) => `#${issue}`).join(", ");
  return `Withheld until the factory completes the brief: ${list}. The factory must complete each brief before it reaches the owner.`;
}

export interface RunPageSummary {
  readonly checks: readonly PageCheck[];
  readonly withheld: readonly number[];
  readonly incomplete: readonly number[];
  readonly wouldWithhold: readonly number[];
}

export function runPagesOf(
  read: PageRead,
  enforce: boolean,
  graph: readonly { readonly number: number; readonly body: string }[],
  heldBack: readonly { readonly issue: number }[],
): RunPageSummary {
  const unheld = incompleteOf(read.items);
  const bodies = new Map(graph.map((issue) => [issue.number, issue.body]));
  const heldIncomplete = heldBack.flatMap(({ issue }) =>
    "missing" in parseBrief(bodies.get(issue) ?? "") ? [issue] : [],
  );
  return {
    checks: read.checks,
    withheld: enforce ? [...read.withheld, ...unheld] : [],
    incomplete: [...read.incomplete, ...heldIncomplete],
    wouldWithhold: enforce ? [] : unheld,
  };
}
