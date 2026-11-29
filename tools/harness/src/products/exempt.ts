// The exempt list in docs/domains/context-map.md: the open containers the product label
// check does not report (ADR 0193, #2284). A grilling source, a delivery rollup and a
// concept rollup span products, so they carry no single product label; a spec and a
// concept carry their own label instead. The list is the only place a container with no
// label or marker is named, so the check never guesses. The layout is fixed: this reads
// it by its markers and columns and refuses anything else, naming the line that breaks it.

import { ProductsError } from "./error.js";
import { cellsOf, markedBlock, type MarkedLine } from "./markup.js";

export const EXEMPT_KINDS = [
  "grilling-source",
  "delivery-rollup",
  "concept",
] as const;
export type ExemptKind = (typeof EXEMPT_KINDS)[number];

/** One exempt container: its issue number, its kind, and why the check does not report it. */
export interface ExemptRow {
  number: number;
  kind: ExemptKind;
  reason: string;
}

const HEADER = ["Issue", "Kind", "Reason"];
const ISSUE = /^#\d+$/;
const RULE_CELL = /^:?-+:?$/;

/** Checks the header and the rule line under it; the data rows follow. */
function checkHeading(body: MarkedLine[]): void {
  const header = body[0] === undefined ? undefined : cellsOf(body[0].text);
  if (header === undefined || header.join("|") !== HEADER.join("|")) {
    throw new ProductsError(
      "The exempt list header must be | Issue | Kind | Reason |, in that order.",
    );
  }
  const rule = body[1] === undefined ? undefined : cellsOf(body[1].text);
  if (rule === undefined || !rule.every((cell) => RULE_CELL.test(cell))) {
    throw new ProductsError(
      "The exempt list needs a | --- | rule line under its header.",
    );
  }
}

/** Reads one data row's fields, refusing a value the layout does not allow. */
function fieldsOf(entry: MarkedLine): ExemptRow {
  const cells = cellsOf(entry.text);
  if (cells === undefined) {
    throw new ProductsError(
      `Line ${entry.line} of the exempt list is not a table row; every row starts and ends with |.`,
    );
  }
  if (!isThreeCells(cells)) {
    throw new ProductsError(
      `Row on line ${entry.line} of the exempt list has ${cells.length} cells; the layout has three: Issue, Kind, Reason.`,
    );
  }
  const [issue, kind, reason] = cells;
  if (!ISSUE.test(issue)) {
    throw new ProductsError(
      `Issue "${issue}" on line ${entry.line} must be #<number>, such as #1122.`,
    );
  }
  if (!isExemptKind(kind)) {
    throw new ProductsError(
      `Kind "${kind}" on line ${entry.line} is not one of grilling-source, delivery-rollup, concept.`,
    );
  }
  if (reason === "") {
    throw new ProductsError(
      `Reason on line ${entry.line} is empty; say why the issue is exempt.`,
    );
  }
  return {
    number: Number(issue.slice(1)),
    kind,
    reason,
  };
}

/** A row of exactly the three cells the layout has, so its fields can be read by position. */
function isThreeCells(cells: string[]): cells is [string, string, string] {
  return cells.length === HEADER.length;
}

/** Whether a kind cell is one the exempt list names. */
function isExemptKind(value: string): value is ExemptKind {
  return EXEMPT_KINDS.some((kind) => kind === value);
}

/**
 * Reads the exempt list between its markers. Refuses a missing or repeated marker, a
 * header or rule line that is not the layout, a row that is not three cells, an issue
 * that is not #<number>, a kind outside its rule, an empty reason, and an issue that
 * two rows both name. Every refusal names the line it found. An empty list exempts nothing.
 */
export function parseExemptTable(text: string): ExemptRow[] {
  const body = markedBlock(text, "exempt", "exempt list");
  checkHeading(body);
  const rows = body.slice(2).map(fieldsOf);
  const seen = new Set<number>();
  for (const row of rows) {
    if (seen.has(row.number)) {
      throw new ProductsError(
        `#${row.number} appears in two rows; an issue is exempt once.`,
      );
    }
    seen.add(row.number);
  }
  return rows;
}
