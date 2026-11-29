// The classification list: every ADR number mapped to its home, a domain slug or platform. The move script reads it (#2315), and a new ADR's pull request adds its entry (write-adr, #2313).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { FlowError, parseFlow, type Flow } from "../kb/index.js";
import { AdrError } from "./adr.js";

/**
 * The list's path from the repository root. Its format, the one contract its
 * readers share:
 *
 * - JSON-compatible YAML: one flow map, which Prettier may end with trailing
 *   commas. It holds no comments.
 * - Each key is an ADR number in four digits, as in the ADR's file name
 *   (`"0001"`). Keys run in strictly ascending order, so a repeated number is
 *   refused rather than silently overwritten.
 * - Each value is `{ "home": "<slug>", "why": "<one line>" }` and nothing
 *   else. `home` is a domain slug from `docs/domains/context-map.md` (one of
 *   the 16 domains or a dormant domain) or `platform`, for an ADR that stays
 *   in `docs/decisions/`. `why` says in one line why the ADR belongs there.
 * - Every ADR in the tree has an entry. A new ADR's pull request adds its
 *   number in the same change.
 */
export const CLASSIFICATION = "docs/decisions/classification.yaml";

/** The home of an ADR that stays at the root, in `docs/decisions/`. */
export const PLATFORM = "platform";

/** One entry: an ADR number, the domain slug or platform it belongs to, and why. */
export interface Classified {
  number: string;
  home: string;
  why: string;
}

/** The list does not have the documented shape; the message says where and how to fix it. */
export class ClassificationError extends AdrError {}

const NUMBER = /^\d{4}$/;
const SLUG = /^[a-z][a-z0-9-]*$/;
const ENTRY_SHAPE = `{ "home": "<domain slug or platform>", "why": "<one line>" }`;

function refuse(problem: string): ClassificationError {
  return new ClassificationError(`${CLASSIFICATION}: ${problem}`);
}

/** The list's top-level map, or a refusal naming the parser's reason. */
function topLevel(text: string): ReadonlyMap<string, Flow> {
  let value: Flow;
  try {
    value = parseFlow(text);
  } catch (error) {
    if (error instanceof FlowError) {
      throw new ClassificationError(
        `${CLASSIFICATION} is not a JSON-compatible YAML flow map: ${error.message}; fix the syntax, then retry.`,
      );
    }
    throw error;
  }
  if (!(value instanceof Map)) {
    throw new ClassificationError(
      `${CLASSIFICATION} must be one map from ADR number to entry, such as { "0001": { "home": "cli", "why": "..." } }.`,
    );
  }
  return value;
}

/** One entry's home and reason, checked against the documented shape. */
function entryOf(number: string, value: Flow): Classified {
  const fields = value instanceof Map ? value : null;
  const home = fields?.get("home");
  const why = fields?.get("why");
  if (
    fields?.size !== 2 ||
    typeof home !== "string" ||
    typeof why !== "string"
  ) {
    throw refuse(`ADR ${number} must map to ${ENTRY_SHAPE}.`);
  }
  if (!SLUG.test(home)) {
    throw refuse(
      `ADR ${number} has home "${home}"; use a domain slug from docs/domains/context-map.md or ${PLATFORM}.`,
    );
  }
  if (why.trim() === "") {
    throw refuse(
      `ADR ${number} gives no why; say in one line why the ADR belongs to its home.`,
    );
  }
  return { number, home, why };
}

/**
 * Every entry of the classification list, in list order. Throws
 * ClassificationError at the first entry that breaks the documented format;
 * any other error is rethrown unchanged. Pure: the caller reads the file.
 */
export function parseClassification(text: string): Classified[] {
  const entries: Classified[] = [];
  let previous = "";
  for (const [number, value] of topLevel(text)) {
    if (!NUMBER.test(number)) {
      throw refuse(
        `key "${number}" is not a four-digit ADR number; write it as in the ADR file name, such as "0001".`,
      );
    }
    if (number <= previous) {
      throw refuse(
        `ADR ${number} comes after ADR ${previous}; list each number once, in ascending order.`,
      );
    }
    previous = number;
    entries.push(entryOf(number, value));
  }
  return entries;
}

/** The ADR numbers in the tree that the list has no entry for, in ascending order. */
export function unclassifiedNumbers(
  list: readonly Classified[],
  numbers: readonly string[],
): string[] {
  const classified = new Set(list.map((entry) => entry.number));
  return numbers.filter((number) => !classified.has(number)).sort();
}
