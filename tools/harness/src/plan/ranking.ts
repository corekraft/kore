import { join } from "node:path";
import { FlowError, parseFlow, type Flow } from "../kb/index.js";
import type { CliDeps } from "../runtime/index.js";

export const RANKING_PATH = "docs/domains/ranking.yaml";

export const RANKING_VALUES = [1, 2, 3, 5, 8, 13] as const;
export type RankingValue = (typeof RANKING_VALUES)[number];

export const TIME_CRITICALITIES = ["normal", "urgent"] as const;
export type TimeCriticality = (typeof TIME_CRITICALITIES)[number];

export interface Rank {
  readonly value: RankingValue;
  readonly timeCriticality: TimeCriticality;
}

export interface Ranking {
  readonly products: ReadonlyMap<string, Rank>;
  readonly capabilities: ReadonlyMap<string, Rank>;
}

export class RankingError extends Error {}

const SECTIONS: readonly string[] = ["products", "capabilities"];
const ENTRY_KEYS = ["value", "timeCriticality"];
const VALUE_FIX = `use one of ${RANKING_VALUES.join(", ")}`;
const TIME_FIX = "use normal (x1) or urgent (x2)";
const SHAPE = `write one map with "products" and "capabilities" maps, as the empty example does`;

function describe(flow: Flow | undefined): string {
  if (flow === undefined) {
    return "missing";
  }
  if (typeof flow === "string") {
    return flow;
  }
  return flow instanceof Map ? "a map" : "a list";
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function unusable(file: string, problems: readonly string[]): RankingError {
  return new RankingError(
    `ranking ${file} is not usable:\n${problems.map((p) => `- ${p}`).join("\n")}`,
  );
}

function valueOf(
  path: string,
  flow: Flow | undefined,
  problems: string[],
): RankingValue | undefined {
  const found =
    typeof flow === "string"
      ? RANKING_VALUES.find((value) => String(value) === flow)
      : undefined;
  if (found === undefined) {
    problems.push(`${path}.value is ${describe(flow)}; ${VALUE_FIX}`);
  }
  return found;
}

function timeOf(
  path: string,
  flow: Flow | undefined,
  problems: string[],
): TimeCriticality | undefined {
  const found =
    typeof flow === "string"
      ? TIME_CRITICALITIES.find((time) => time === flow)
      : undefined;
  if (found === undefined) {
    problems.push(`${path}.timeCriticality is ${describe(flow)}; ${TIME_FIX}`);
  }
  return found;
}

function rankOf(
  path: string,
  entry: Flow,
  problems: string[],
): Rank | undefined {
  if (!(entry instanceof Map)) {
    problems.push(
      `${path} must be a map with value and timeCriticality; write { "value": 1, "timeCriticality": "normal" }`,
    );
    return undefined;
  }
  for (const key of entry.keys()) {
    if (!ENTRY_KEYS.includes(key)) {
      problems.push(
        `${path} has an unknown key ${key}; keep only value and timeCriticality`,
      );
    }
  }
  const value = valueOf(path, entry.get("value"), problems);
  const timeCriticality = timeOf(path, entry.get("timeCriticality"), problems);
  if (value === undefined || timeCriticality === undefined) {
    return undefined;
  }
  return { value, timeCriticality };
}

function readSection(
  top: ReadonlyMap<string, Flow>,
  section: string,
  problems: string[],
): Map<string, Rank> {
  const ranks = new Map<string, Rank>();
  const map = top.get(section);
  if (map === undefined) {
    problems.push(
      `ranking has no ${section} map; add "${section}": {} (an empty map ranks nothing)`,
    );
  } else if (!(map instanceof Map)) {
    problems.push(
      `${section} must be a map from name to { value, timeCriticality }; write it as a map, even an empty one`,
    );
  } else {
    for (const [name, entry] of map) {
      const rank = rankOf(`${section}.${name}`, entry, problems);
      if (rank !== undefined) {
        ranks.set(name, rank);
      }
    }
  }
  return ranks;
}

export function parseRanking(text: string, file: string): Ranking {
  let document: Flow;
  try {
    document = parseFlow(text);
  } catch (error) {
    if (!(error instanceof FlowError)) {
      throw error;
    }
    throw new RankingError(
      `ranking ${file} is not JSON-compatible YAML (${error.message}); ${SHAPE}`,
    );
  }
  if (!(document instanceof Map)) {
    throw unusable(file, [`ranking must be one map; ${SHAPE}`]);
  }
  const problems: string[] = [];
  for (const key of document.keys()) {
    if (!SECTIONS.includes(key)) {
      problems.push(
        `ranking has an unknown key ${key}; keep only products and capabilities`,
      );
    }
  }
  const products = readSection(document, "products", problems);
  const capabilities = readSection(document, "capabilities", problems);
  if (problems.length > 0) {
    throw unusable(file, problems);
  }
  return { products, capabilities };
}

export function productRank(
  ranking: Ranking,
  product: string,
): Rank | undefined {
  return ranking.products.get(product);
}

export function capabilityRank(
  ranking: Ranking,
  capability: string,
  product: string,
): Rank | undefined {
  return ranking.capabilities.get(capability) ?? ranking.products.get(product);
}

export async function readRanking(
  deps: Pick<CliDeps, "fs" | "root">,
): Promise<Ranking | null> {
  const path = join(await deps.root(), RANKING_PATH);
  let text: string;
  try {
    text = await deps.fs.readFile(path);
  } catch (error) {
    if (isMissingFile(error)) {
      return null;
    }
    throw error;
  }
  return parseRanking(text, RANKING_PATH);
}
