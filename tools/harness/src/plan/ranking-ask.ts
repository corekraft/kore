import { signedBody } from "../sender/index.js";
import type { Ranking } from "./ranking.js";

export const RANKING_ITEM_MARKER = "<!-- ranking-ask:item -->";

export const RANKING_ASK_COMMAND = "plan ranking-ask";

export class RankingAskError extends Error {}

export interface RankingAskPorts {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly existing: () => Promise<readonly number[]>;
  readonly post: (body: string) => Promise<string>;
  readonly update: (id: number, body: string) => Promise<string>;
}

export interface Asked {
  readonly action: "posted" | "updated";
  readonly url: string;
}

function rankLine(
  name: string,
  value: number,
  timeCriticality: string,
): string {
  return `- ${name}: value ${value}, ${timeCriticality}`;
}

export function rankingItem(ranking: Ranking): string {
  const products = [...ranking.products].map(([name, rank]) =>
    rankLine(name, rank.value, rank.timeCriticality),
  );
  const overrides = [...ranking.capabilities].map(([name, rank]) =>
    rankLine(name, rank.value, rank.timeCriticality),
  );
  const lines = [
    RANKING_ITEM_MARKER,
    "**Decision: the product ranking (plan 18, #2224).** It waits for your answer. Nothing is written until you answer.",
    "",
    "Each cross-domain product, with its value (1, 2, 3, 5, 8 or 13) and time-criticality (normal ×1 or urgent ×2):",
    "",
    ...products,
    "",
    "Products not listed stay unranked, so bd priority applies to their work.",
    "",
  ];
  if (overrides.length > 0) {
    lines.push(
      "Capabilities with their own value, overriding their product:",
      "",
      ...overrides,
      "",
    );
  }
  lines.push(
    "Capabilities take their cross-domain product's value and time-criticality, pre-filled. Accepting the pre-fill accepts them.",
    "",
    "Recommended: accept the ranking as listed.",
    "",
    "Reply with a plain comment: `approve` accepts it all. Any other text is read back to you before anything is written.",
    "",
    "It never defaults on silence: until you answer, no ranking is written, and bd priority applies to all work.",
  );
  return lines.join("\n");
}

export async function askRanking(
  ports: RankingAskPorts,
  ranking: Ranking,
): Promise<Asked> {
  if (ranking.products.size === 0) {
    throw new RankingAskError(
      "the ranking has no products, so there is nothing to ask the owner. Add each cross-domain product with its value and timeCriticality to the ranking file, then rerun.",
    );
  }
  const signed = signedBody(
    ports.env,
    RANKING_ASK_COMMAND,
    rankingItem(ranking),
  );
  if ("error" in signed) {
    throw new RankingAskError(signed.error);
  }
  const ids = await ports.existing();
  if (ids.length > 1) {
    const found = ids.map((id) => `#issuecomment-${id}`).join(", ");
    throw new RankingAskError(
      `${ids.length} comments on the owner-items issue carry the ranking item (${found}), so nothing was changed. Delete all but one of them, then rerun.`,
    );
  }
  const [existing] = ids;
  if (existing === undefined) {
    return { action: "posted", url: await ports.post(signed.body) };
  }
  return { action: "updated", url: await ports.update(existing, signed.body) };
}
