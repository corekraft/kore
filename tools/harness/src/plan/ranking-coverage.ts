// The pre-fill and the coverage check (#2613): a capability that serves exactly one ranked cross-domain product takes that product's value and time-criticality. prefillRanking adds the missing entries to a ranking, the way #2601 pre-filled the first one, and rankingCoverage reads the charters and the ranking file for kb-check, so a charter PR that adds such a capability without its entry fails before merge. The check reports only a missing entry: an entry that differs from its product is an owner's override (plan 18), and kb-check never fails it.
// Docs: infra/plans/18-product-lanes.md (Step 6), ADR 0190

import {
  readDomainDocuments,
  type Capability,
  type Finding,
  type TreeDeps,
} from "../kb/index.js";
import { singleProductRank } from "./single-product-rank.js";
import {
  RANKING_PATH,
  RankingError,
  parseRanking,
  type Ranking,
} from "./ranking.js";

/** What the rule reads of a capability: its id, the products it serves and the charter line that declares it. */
export type RankedCapability = Pick<
  Capability,
  "id" | "products" | "file" | "line"
>;

/** The ranking with each single-product capability's entry added from its product, where the ranking holds none; an entry already there, even an override, is kept as it is. */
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

/** Each single-product capability with no ranking entry, at the line its charter declares it on. An entry that differs from its product's rank is an override and is not a finding. */
export function rankingCoverageFindings(
  capabilities: readonly RankedCapability[],
  ranking: Ranking,
): Finding[] {
  const findings: Finding[] = [];
  for (const cap of capabilities) {
    const single = singleProductRank(cap, ranking);
    if (single === undefined || ranking.capabilities.has(cap.id)) {
      continue;
    }
    const { product, rank } = single;
    const entry = `{ "value": ${rank.value}, "timeCriticality": "${rank.timeCriticality}" }`;
    findings.push({
      file: cap.file,
      line: cap.line,
      message: `capability ${cap.id} serves one ranked product, ${product}, and has no entry in ${RANKING_PATH}`,
      fix: `add "${cap.id}": ${entry} to capabilities in ${RANKING_PATH}`,
    });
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
