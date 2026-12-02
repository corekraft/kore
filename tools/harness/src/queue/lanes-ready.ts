import { laneOf } from "../lanes/index.js";
import type { GraphEdge, IssueInput, Ranking } from "../plan/index.js";
import {
  classOf,
  criticalChainOf,
  scoreOf,
  type ItemClass,
} from "./priority.js";
import { unblockOf } from "./unblock.js";

const DEFAULT_PRIORITY = 2;

const UNRANKED: { readonly class: ItemClass; readonly score: number } = {
  class: "standard",
  score: 0,
};

const NO_PRODUCTS: ReadonlyMap<number, string> = new Map();

export interface LanesReadyInput {
  readonly issues: readonly IssueInput[];
  readonly edges: readonly GraphEdge[];
  readonly priorities: ReadonlyMap<number, number>;
  readonly ranking?: Ranking | null;
  readonly products?: ReadonlyMap<number, string>;
}

export interface ReadyItem {
  readonly number: number;
  readonly priority: number;
  readonly unblocks: number;
  readonly class: ItemClass;
  readonly score: number;
  readonly createdAt?: string;
}

const waitsOn = (
  number: number,
  edges: readonly GraphEdge[],
  open: ReadonlySet<number>,
): boolean =>
  edges.some(
    (edge) =>
      edge.blocked === number && !edge.hotFile && open.has(edge.blocker),
  );

const isUnassigned = (issue: IssueInput): boolean =>
  (issue.assignees ?? []).length === 0;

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

function compareItems(a: ReadyItem, b: ReadyItem): number {
  return (
    a.priority - b.priority ||
    b.unblocks - a.unblocks ||
    compareAge(a.createdAt, b.createdAt) ||
    a.number - b.number
  );
}

function compareClass(a: ItemClass, b: ItemClass): number {
  if (a === b) {
    return 0;
  }
  return a === "expedite" ? -1 : 1;
}

function compareComputed(a: ReadyItem, b: ReadyItem): number {
  return (
    compareClass(a.class, b.class) ||
    b.score - a.score ||
    b.unblocks - a.unblocks ||
    compareAge(a.createdAt, b.createdAt) ||
    a.number - b.number
  );
}

export function readyOrder(
  ranked: boolean,
): (a: ReadyItem, b: ReadyItem) => number {
  return ranked ? compareComputed : compareItems;
}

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

export function itemsOf(input: LanesReadyInput): Map<number, ReadyItem> {
  const context = contextOf(input);
  return new Map(
    input.issues
      .filter((issue) => context.open.has(issue.number))
      .map((issue) => [issue.number, itemOf(issue, input, context)]),
  );
}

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
