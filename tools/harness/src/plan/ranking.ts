// The product ranking: the owner's value and time-criticality for each cross-domain product and capability, read from one repository file in JSON-compatible YAML and schema-checked up front. A missing file is no ranking, the fallback to bd priority; an invalid file is an error naming each problem and its fix. The ranked items are cross-domain products (#2237), not outcomes: "outcome" keeps its glossary meaning.
// Docs: infra/plans/18-product-lanes.md

import { join } from "node:path";
import { FlowError, parseFlow, type Flow } from "../kb/index.js";
import type { CliDeps } from "../runtime/index.js";

/**
 * Where the ranking file sits, relative to the repository root.
 * TODO(#2157): the domains topic agrees this path under docs/domains/; until it does, the constant holds the path the ranking ticket (#2223) proposed.
 */
export const RANKING_PATH = "docs/domains/ranking.yaml";

/** The values a cross-domain product or capability may carry. */
export const RANKING_VALUES = [1, 2, 3, 5, 8, 13] as const;
export type RankingValue = (typeof RANKING_VALUES)[number];

/** normal is ×1 and urgent is ×2 in the computed priority. */
export const TIME_CRITICALITIES = ["normal", "urgent"] as const;
export type TimeCriticality = (typeof TIME_CRITICALITIES)[number];

/** One rank: the value an item carries and how time-critical it is. */
export interface Rank {
  readonly value: RankingValue;
  readonly timeCriticality: TimeCriticality;
}

/** The ranked cross-domain products and the ranked capabilities, each by its name. */
export interface Ranking {
  readonly products: ReadonlyMap<string, Rank>;
  readonly capabilities: ReadonlyMap<string, Rank>;
}

/** A ranking file that cannot be used; the message names each problem and its fix. */
export class RankingError extends Error {}

const SECTIONS: readonly string[] = ["products", "capabilities"];
const ENTRY_KEYS = ["value", "timeCriticality"];
const VALUE_FIX = `use one of ${RANKING_VALUES.join(", ")}`;
const TIME_FIX = "use normal (x1) or urgent (x2)";
const SHAPE = `write one map with "products" and "capabilities" maps, as the empty example does`;

/** What a flow value reads as in a problem message. */
function describe(flow: Flow | undefined): string {
  if (flow === undefined) {
    return "missing";
  }
  if (typeof flow === "string") {
    return flow;
  }
  return flow instanceof Map ? "a map" : "a list";
}

/** Whether a read failed because the file is not there, the one failure that means no ranking. */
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

/** One entry's rank, or undefined after reporting each problem with it. */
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

/** One section's ranks by name, reporting each problem with the section's shape. */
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

/**
 * Parses the ranking text into typed ranks. Every problem is reported at once, each
 * naming its path in the file and the fix; a text that is not JSON-compatible YAML
 * is refused with the shape it must take.
 */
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

/** The rank of a cross-domain product, or undefined when it is not ranked. */
export function productRank(
  ranking: Ranking,
  product: string,
): Rank | undefined {
  return ranking.products.get(product);
}

/**
 * The rank of a capability: its own entry when it has one, otherwise its
 * cross-domain product's rank, value and time-criticality both. Undefined when
 * neither is ranked.
 */
export function capabilityRank(
  ranking: Ranking,
  capability: string,
  product: string,
): Rank | undefined {
  return ranking.capabilities.get(capability) ?? ranking.products.get(product);
}

/**
 * The repository's ranking, or null when it has no ranking file yet: the fallback
 * to bd priority, not an error. A file that exists and is invalid throws a
 * RankingError; any other read failure is rethrown.
 */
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
