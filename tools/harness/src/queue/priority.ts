/**
 * Computed priority for `queue lanes-ready` (plan 18, Priority and competition): an item's class
 * and score, worked out on read from the product ranking. Pure: the caller passes the ranking,
 * the edges, each open issue's product and the open set in, so nothing here reads GitHub, bd or
 * the ranking file, and nothing is written to bd.
 *
 * A capability is not scored yet: no issue names the capability it serves, and a capability
 * inherits its product's value, so the score counts each ranked product an item unblocks, once.
 */
import {
  longestChain,
  type GraphEdge,
  type Ranking,
  type Rank,
} from "../plan/index.js";

/** An item that gates this many or more others is expedite, wherever it sits. */
export const EXPEDITE_GATE = 3;

export type ItemClass = "expedite" | "standard";

/** normal is ×1 and urgent is ×2 (plan 18). */
export const weightOf = (rank: Rank): number =>
  rank.value * (rank.timeCriticality === "urgent" ? 2 : 1);

/**
 * The ranked product on top: the highest weight, and on a tie the slug that sorts first. Undefined
 * when no product is ranked.
 */
export function topProductOf(ranking: Ranking): string | undefined {
  let top: { slug: string; weight: number } | undefined;
  for (const [slug, rank] of ranking.products) {
    const weight = weightOf(rank);
    if (
      top === undefined ||
      weight > top.weight ||
      (weight === top.weight && slug < top.slug)
    ) {
      top = { slug, weight };
    }
  }
  return top?.slug;
}

/**
 * The score of an item: the weight of every ranked product among its transitive dependents, each
 * product once. Its size is 1 for every ticket, so the score is the sum itself.
 */
export function scoreOf(
  dependents: ReadonlySet<number>,
  ranking: Ranking,
  products: ReadonlyMap<number, string>,
): number {
  const counted = new Set<string>();
  let score = 0;
  for (const dependent of dependents) {
    const slug = products.get(dependent);
    const rank = slug === undefined ? undefined : ranking.products.get(slug);
    if (slug === undefined || rank === undefined || counted.has(slug)) {
      continue;
    }
    counted.add(slug);
    score += weightOf(rank);
  }
  return score;
}

export interface CriticalChainInput {
  readonly ranking: Ranking;
  readonly edges: readonly GraphEdge[];
  /** Each open issue's product slug; an issue with no product is not on any product's chain. */
  readonly products: ReadonlyMap<number, string>;
  readonly open: ReadonlySet<number>;
}

/**
 * The open tickets on the top product's critical chain: the longest blocked-by chain among that
 * product's open tickets. A hot-file link is not a dependency, so it is dropped first. Empty when
 * no product is ranked or the links hold a loop, where the cycle rule names the loop instead.
 */
export function criticalChainOf(
  input: CriticalChainInput,
): ReadonlySet<number> {
  const top = topProductOf(input.ranking);
  if (top === undefined) {
    return new Set();
  }
  const members = new Set(
    [...input.open].filter((number) => input.products.get(number) === top),
  );
  const successors = new Map<number, number[]>();
  for (const number of members) {
    successors.set(number, []);
  }
  for (const edge of input.edges) {
    if (
      !edge.hotFile &&
      members.has(edge.blocker) &&
      members.has(edge.blocked)
    ) {
      successors.get(edge.blocker)?.push(edge.blocked);
    }
  }
  for (const list of successors.values()) {
    list.sort((a, b) => a - b);
  }
  return new Set(longestChain(members, successors) ?? []);
}

/** Expedite for an item on the top product's critical chain, or one that gates the gate's count of others. */
export const classOf = (unblocks: number, onTopChain: boolean): ItemClass =>
  onTopChain || unblocks >= EXPEDITE_GATE ? "expedite" : "standard";
