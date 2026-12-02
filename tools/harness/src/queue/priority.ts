import {
  longestChain,
  type GraphEdge,
  type Ranking,
  type Rank,
} from "../plan/index.js";

export const EXPEDITE_GATE = 3;

export type ItemClass = "expedite" | "standard";

export const weightOf = (rank: Rank): number =>
  rank.value * (rank.timeCriticality === "urgent" ? 2 : 1);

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
  readonly products: ReadonlyMap<number, string>;
  readonly open: ReadonlySet<number>;
}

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

export const classOf = (unblocks: number, onTopChain: boolean): ItemClass =>
  onTopChain || unblocks >= EXPEDITE_GATE ? "expedite" : "standard";
