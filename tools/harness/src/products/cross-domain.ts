import { ProductsError } from "./error.js";
import { cellsOf, markedBlock, type MarkedLine } from "./markup.js";

export interface CrossDomainRow {
  slug: string;
  owns: string[];
}

const HEADER = ["Slug", "Result", "Needs", "Owns"];
const SLUG = /^[a-z][a-z0-9-]*$/;
const RULE_CELL = /^:?-+:?$/;
const GLOB_SEPARATOR = ", ";

function checkHeading(body: MarkedLine[]): void {
  const header = body[0] === undefined ? undefined : cellsOf(body[0].text);
  if (header === undefined || header.join("|") !== HEADER.join("|")) {
    throw new ProductsError(
      "The cross-domain table header must be | Slug | Result | Needs | Owns |, in that order.",
    );
  }
  const rule = body[1] === undefined ? undefined : cellsOf(body[1].text);
  if (rule === undefined || !rule.every((cell) => RULE_CELL.test(cell))) {
    throw new ProductsError(
      "The cross-domain table needs a | --- | rule line under its header.",
    );
  }
}

function globsOf(cell: string, line: number): string[] {
  if (cell === "") {
    throw new ProductsError(
      `Owns on line ${line} is empty; list the glob patterns the product owns, each in backticks.`,
    );
  }
  const globs = cell.split(GLOB_SEPARATOR).map((item) => item.trim());
  if (!globs.every((item) => /^`[^`]+`$/.test(item))) {
    throw new ProductsError(
      `Owns "${cell}" on line ${line} must list glob patterns in backticks, separated by ", ", such as \`tools/*/integration/contracts/<slug>/**\`.`,
    );
  }
  return globs.map((item) => item.slice(1, -1));
}

function rowOf(entry: MarkedLine): CrossDomainRow {
  const cells = cellsOf(entry.text);
  if (cells === undefined) {
    throw new ProductsError(
      `Line ${entry.line} of the cross-domain table is not a table row; every row starts and ends with |.`,
    );
  }
  if (cells.length !== HEADER.length) {
    throw new ProductsError(
      `Row on line ${entry.line} of the cross-domain table has ${cells.length} cells; the layout has four: Slug, Result, Needs, Owns.`,
    );
  }
  const [slug = "", , , owns = ""] = cells;
  if (!SLUG.test(slug)) {
    throw new ProductsError(
      `Slug "${slug}" on line ${entry.line} must match ^[a-z][a-z0-9-]*$; rename it in the cross-domain table.`,
    );
  }
  return { slug, owns: globsOf(owns, entry.line) };
}

export function parseCrossDomainTable(text: string): CrossDomainRow[] {
  const body = markedBlock(text, "cross-domain", "cross-domain table");
  checkHeading(body);
  const rows = body.slice(2).map(rowOf);
  if (rows.length === 0) {
    throw new ProductsError(
      "The cross-domain table has no rows; it must list each cross-domain product's owned paths.",
    );
  }
  const slugs = new Set<string>();
  for (const row of rows) {
    if (slugs.has(row.slug)) {
      throw new ProductsError(
        `Slug "${row.slug}" appears in two rows; a slug appears in one row only.`,
      );
    }
    slugs.add(row.slug);
  }
  return rows;
}
