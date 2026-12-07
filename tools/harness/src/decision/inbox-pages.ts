import type { InboxItem } from "./inbox-render.js";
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
}

export async function withPageStates(
  items: readonly InboxItem[],
  pageState: PageStateOf | undefined,
  enforce = false,
): Promise<PageRead> {
  if (pageState === undefined) {
    return { items, checks: [], withheld: [] };
  }
  const checks: PageCheck[] = [];
  const withheld: number[] = [];
  const read: InboxItem[] = [];
  for (const item of items) {
    if (item.route !== "one-way") {
      read.push(item);
      continue;
    }
    const page = await pageState(item.issue);
    checks.push({ issue: item.issue, page });
    if (enforce && (page.state === "missing" || page.state === "stale")) {
      withheld.push(item.issue);
      continue;
    }
    const linked = page.state === "current" || page.state === "stale";
    read.push(linked ? { ...item, page: pageLinkOf(item.issue) } : item);
  }
  return { items: read, checks, withheld };
}

export async function boardItemsOf(
  open: readonly OpenDecision[],
  twoWayOn: boolean,
  flags: RouteFlags,
  pageState: PageStateOf | undefined,
  enforce = false,
): Promise<PageRead> {
  const routed = open
    .map((decision) => inboxItemOf(decision, twoWayOn, ...flags))
    .filter((item): item is InboxItem => item !== undefined);
  return withPageStates(routed, pageState, enforce);
}

export function withheldLineOf(numbers: readonly number[]): string | undefined {
  if (numbers.length === 0) {
    return undefined;
  }
  const list = numbers.map((issue) => `#${issue}`).join(", ");
  return `Withheld from the owner: ${list}. The factory must write their decision pages before they reach the owner.`;
}

export function unknownPageRefusal(
  checks: readonly PageCheck[],
): string | undefined {
  const unknown = checks.flatMap(({ issue, page }) =>
    page.state === "unknown"
      ? [`#${issue} (${page.cause.replace(/\.$/, "")})`]
      : [],
  );
  if (unknown.length === 0) {
    return undefined;
  }
  return `The decision page state cannot be read for ${unknown.join(", ")}, so the inbox writes nothing. Fix the read named in the cause, then rerun \`harness decision inbox\`.`;
}

export function incompleteOf(items: readonly InboxItem[]): number[] {
  return items.flatMap((item) =>
    item.route === "incomplete" ? [item.issue] : [],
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
