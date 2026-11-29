/**
 * The ready items of one lane (plan 18 Step 3): open issues the lane places, with no
 * assignee and no open dependency. With no product ranking they sort in bd priority order,
 * then unblock count, then age. With a ranking they sort by computed class (expedite before
 * standard), then computed score, then unblock count, then age; the class and score are computed
 * on read, never written to bd (plan 18, Priority and competition).
 * Pure: the caller reads GitHub, bd and the ranking and passes them in, so nothing here reads
 * or writes anything. bd priorities are read, never rewritten.
 */
import { laneOf } from "../lanes/index.js";
import type { GraphEdge, IssueInput, Ranking } from "../plan/index.js";
import {
  classOf,
  criticalChainOf,
  scoreOf,
  type ItemClass,
} from "./priority.js";
import { unblockOf } from "./unblock.js";

/** The priority of an issue with no bd item: the default lanes sync gives an item it creates. */
const DEFAULT_PRIORITY = 2;

/** An item's class and score when no ranking exists: standard, and nothing scored. */
const UNRANKED: { readonly class: ItemClass; readonly score: number } = {
  class: "standard",
  score: 0,
};

const NO_PRODUCTS: ReadonlyMap<number, string> = new Map();

export interface LanesReadyInput {
  /** The open and closed issues, as the graph reader returned them. */
  readonly issues: readonly IssueInput[];
  /** Every blocked-by edge of those issues, as the work graph built them. */
  readonly edges: readonly GraphEdge[];
  /** bd's priority by issue number; an issue not listed takes the default. */
  readonly priorities: ReadonlyMap<number, number>;
  /** The product ranking, or null (or absent) when the repository has none: the bd-priority order stays. */
  readonly ranking?: Ranking | null;
  /** Each open issue's product slug, from its product label; an issue not listed has none. */
  readonly products?: ReadonlyMap<number, string>;
}

export interface ReadyItem {
  readonly number: number;
  /** bd's priority, lower first. */
  readonly priority: number;
  /** The open items that transitively wait on this one, from the unblock counter. */
  readonly unblocks: number;
  /** Expedite when on the top product's critical chain or gating the gate's count; standard otherwise, and always standard with no ranking. */
  readonly class: ItemClass;
  /** The value of the ranked products this item unblocks, each once; 0 with no ranking. */
  readonly score: number;
  /** When GitHub created the issue, when the caller read it. */
  readonly createdAt?: string;
}

/** An item waits while one of its dependency blockers is open; a hot-file link is not a dependency. */
const waitsOn = (
  number: number,
  edges: readonly GraphEdge[],
  open: ReadonlySet<number>,
): boolean =>
  edges.some(
    (edge) =>
      edge.blocked === number && !edge.hotFile && open.has(edge.blocker),
  );

/** An issue gh reports with no assignee, or does not report one, is unassigned. */
const isUnassigned = (issue: IssueInput): boolean =>
  (issue.assignees ?? []).length === 0;

/** Oldest first; an item with no creation time sorts after the ones that have one. */
function compareAge(a: string | undefined, b: string | undefined): number {
  if (a === b) {
    return 0;
  }
  if (a === undefined) {
    return 1;
  }
  if (b === undefined) {
    return -1;
  }
  return a < b ? -1 : 1;
}

/** bd priority, then unblock count (most first), then age, then issue number. */
function compareItems(a: ReadyItem, b: ReadyItem): number {
  return (
    a.priority - b.priority ||
    b.unblocks - a.unblocks ||
    compareAge(a.createdAt, b.createdAt) ||
    a.number - b.number
  );
}

/** Expedite first, then standard. */
function compareClass(a: ItemClass, b: ItemClass): number {
  if (a === b) {
    return 0;
  }
  return a === "expedite" ? -1 : 1;
}

/** Expedite before standard, then score (most first), then unblock count, then age, then issue number. */
function compareComputed(a: ReadyItem, b: ReadyItem): number {
  return (
    compareClass(a.class, b.class) ||
    b.score - a.score ||
    b.unblocks - a.unblocks ||
    compareAge(a.createdAt, b.createdAt) ||
    a.number - b.number
  );
}

/**
 * The order a lane's ready items sort by, and the order lanes sort by their first item: bd priority
 * with no ranking, computed class, score, unblock count and age once a ranking exists.
 */
export function readyOrder(
  ranked: boolean,
): (a: ReadyItem, b: ReadyItem) => number {
  return ranked ? compareComputed : compareItems;
}

/** What every item of one input is built in: the open issues, the ranking, its products and critical chain. */
interface ItemContext {
  readonly open: ReadonlySet<number>;
  readonly ranking: Ranking | null;
  readonly products: ReadonlyMap<number, string>;
  readonly chain: ReadonlySet<number>;
}

function contextOf(input: LanesReadyInput): ItemContext {
  const open = new Set(
    input.issues
      .filter((issue) => issue.state === "open")
      .map((issue) => issue.number),
  );
  const ranking = input.ranking ?? null;
  const products = input.products ?? NO_PRODUCTS;
  const chain =
    ranking === null
      ? new Set<number>()
      : criticalChainOf({ ranking, edges: input.edges, products, open });
  return { open, ranking, products, chain };
}

/** One issue's item: its priority, the open items it unblocks, and its class and score when ranked. */
function itemOf(
  issue: IssueInput,
  input: LanesReadyInput,
  context: ItemContext,
): ReadyItem {
  const { dependents } = unblockOf(issue.number, {
    edges: input.edges,
    open: context.open,
  });
  const unblocks = dependents.size;
  const computed =
    context.ranking === null
      ? UNRANKED
      : {
          class: classOf(unblocks, context.chain.has(issue.number)),
          score: scoreOf(dependents, context.ranking, context.products),
        };
  return {
    number: issue.number,
    priority: input.priorities.get(issue.number) ?? DEFAULT_PRIORITY,
    unblocks,
    ...computed,
    ...(issue.createdAt === undefined ? {} : { createdAt: issue.createdAt }),
  };
}

/** Each open issue's item, ready or not, for the merge queue's order; a closed issue has none. */
export function itemsOf(input: LanesReadyInput): Map<number, ReadyItem> {
  const context = contextOf(input);
  return new Map(
    input.issues
      .filter((issue) => context.open.has(issue.number))
      .map((issue) => [issue.number, itemOf(issue, input, context)]),
  );
}

/** The ready items of the lane, in queue order. */
export function lanesReady(lane: string, input: LanesReadyInput): ReadyItem[] {
  const context = contextOf(input);
  const ready = input.issues
    .filter(
      (issue) =>
        context.open.has(issue.number) &&
        laneOf(issue.number, issue.labels) === lane &&
        isUnassigned(issue) &&
        !waitsOn(issue.number, input.edges, context.open),
    )
    .map((issue) => itemOf(issue, input, context));
  return ready.sort(readyOrder(context.ranking !== null));
}
