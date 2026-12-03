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

export type RankedCapability = Pick<
  Capability,
  "id" | "products" | "file" | "line"
>;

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
