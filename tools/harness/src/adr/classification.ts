import { FlowError, parseFlow, type Flow } from "../kb/index.js";
import { AdrError } from "./layout.js";

export const CLASSIFICATION = "docs/decisions/classification.yaml";

export const PLATFORM = "platform";

export interface Classified {
  number: string;
  home: string;
  why: string;
}

export class ClassificationError extends AdrError {}

const NUMBER = /^\d{4}$/;
const SLUG = /^[a-z][a-z0-9-]*$/;
const ENTRY_SHAPE = `{ "home": "<domain slug or platform>", "why": "<one line>" }`;

function refuse(problem: string): ClassificationError {
  return new ClassificationError(`${CLASSIFICATION}: ${problem}`);
}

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

export function unclassifiedNumbers(
  list: readonly Classified[],
  numbers: readonly string[],
): string[] {
  const classified = new Set(list.map((entry) => entry.number));
  return numbers.filter((number) => !classified.has(number)).sort();
}
