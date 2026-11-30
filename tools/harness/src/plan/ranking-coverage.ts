// The pre-fill rule and its coverage check (#2613): a capability that serves exactly one ranked cross-domain product takes that product's value and time-criticality. prefillRanking adds those entries to a ranking, the way #2601 pre-filled the first one, and rankingCoverage reads the charters and the ranking file for kb-check, so a charter PR that adds such a capability without its entry fails before merge. The rule is one function, so the pre-fill and the check cannot disagree.
// Docs: infra/plans/18-product-lanes.md (Step 6), ADR 0190

import {
  readDomainDocuments,
  type Capability,
  type Finding,
  type TreeDeps,
} from "../kb/index.js";
import {
  RANKING_PATH,
  RankingError,
  parseRanking,
  productRank,
  type Rank,
  type Ranking,
} from "./ranking.js";

/** What the rule reads of a capability: its id, the products it serves and the charter line that declares it. */
export type RankedCapability = Pick<
  Capability,
  "id" | "products" | "file" | "line"
>;

/** The one ranked product a capability serves and that product's rank, or undefined when it serves none or several. */
export function singleProductRank(
  capability: Pick<RankedCapability, "products">,
  ranking: Ranking,
): { product: string; rank: Rank } | undefined {
  const ranked = capability.products.filter((name) =>
    ranking.products.has(name),
  );
  const [product] = ranked;
  if (ranked.length !== 1 || product === undefined) {
    return undefined;
  }
  const rank = productRank(ranking, product);
  return rank === undefined ? undefined : { product, rank };
}

/** The ranking with each single-product capability's entry added from its product, where the ranking holds none; an entry already there is kept as it is. */
export function prefillRanking(
  capabilities: readonly RankedCapability[],
  ranking: Ranking,
): Ranking {
  const entries = new Map(ranking.capabilities);
  for (const cap of capabilities) {
    const single = singleProductRank(cap, ranking);
    if (single !== undefined && !entries.has(cap.id)) {
      entries.set(cap.id, single.rank);
    }
  }
  return { products: ranking.products, capabilities: entries };
}

/** Each single-product capability whose ranking entry is missing or differs from its product's rank, at the line its charter declares it on. */
export function rankingCoverageFindings(
  capabilities: readonly RankedCapability[],
  ranking: Ranking,
): Finding[] {
  const findings: Finding[] = [];
  for (const cap of capabilities) {
    const single = singleProductRank(cap, ranking);
    if (single === undefined) {
      continue;
    }
    const { product, rank } = single;
    const entry = `{ "value": ${rank.value}, "timeCriticality": "${rank.timeCriticality}" }`;
    const own = ranking.capabilities.get(cap.id);
    if (own === undefined) {
      findings.push({
        file: cap.file,
        line: cap.line,
        message: `capability ${cap.id} serves one ranked product, ${product}, and has no entry in ${RANKING_PATH}`,
        fix: `add "${cap.id}": ${entry} to capabilities in ${RANKING_PATH}`,
      });
    } else if (
      own.value !== rank.value ||
      own.timeCriticality !== rank.timeCriticality
    ) {
      findings.push({
        file: cap.file,
        line: cap.line,
        message: `capability ${cap.id} serves one ranked product, ${product}, but its entry in ${RANKING_PATH} differs from that product's rank`,
        fix: `set "${cap.id}" in capabilities of ${RANKING_PATH} to ${entry}, the product's rank`,
      });
    }
  }
  return findings;
}

/**
 * The coverage findings for a tree: no ranking file is no ranking to check, the fallback to bd priority; a file that does not parse is one finding naming the file, so kb-check reports it rather than faulting.
 */
export function rankingCoverage(tree: TreeDeps): Finding[] {
  const text = tree.read(RANKING_PATH);
  if (text === null) {
    return [];
  }
  let ranking: Ranking;
  try {
    ranking = parseRanking(text, RANKING_PATH);
  } catch (error) {
    if (!(error instanceof RankingError)) {
      throw error;
    }
    const [head = "", ...problems] = error.message.split("\n");
    return [
      {
        file: RANKING_PATH,
        line: 1,
        message:
          problems.length === 0
            ? head
            : `${head} ${problems.map((line) => line.replace(/^- /, "")).join("; ")}`,
        fix: "fix each problem the schema check names, as the ranking file's shape states",
      },
    ];
  }
  return rankingCoverageFindings(
    readDomainDocuments(tree).capabilities,
    ranking,
  );
}
