import { ProductsError } from "./error.js";
import { cellsOf, markedBlock, type MarkedLine } from "./markup.js";

export const EXEMPT_KINDS = [
  "grilling-source",
  "delivery-rollup",
  "concept",
] as const;
export type ExemptKind = (typeof EXEMPT_KINDS)[number];

export interface ExemptRow {
  number: number;
  kind: ExemptKind;
  reason: string;
}

const HEADER = ["Issue", "Kind", "Reason"];
const ISSUE = /^#\d+$/;
const RULE_CELL = /^:?-+:?$/;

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

function isThreeCells(cells: string[]): cells is [string, string, string] {
  return cells.length === HEADER.length;
}

function isExemptKind(value: string): value is ExemptKind {
  return EXEMPT_KINDS.some((kind) => kind === value);
}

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
