// The product table in docs/domains/context-map.md: the one place the products
// and their open items are written down (ADR 0193, #2283). The layout is fixed, so
// this reads it by its markers and columns, never by prose, and refuses anything
// the layout does not allow, naming the line that breaks it.

import { ProductsError } from "./error.js";

export const PRODUCT_KINDS = [
  "domain",
  "dormant",
  "cross-domain",
  "none",
] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

/** One row of the product table: a domain, dormant domain, cross-domain product, or the `none` row. */
export interface ProductRow {
  slug: string;
  kind: ProductKind;
  name: string;
  /** The open issue numbers the row owns; empty for `Items` of `none`. */
  items: number[];
}

const BEGIN = "<!-- products:begin -->";
const END = "<!-- products:end -->";
const HEADER = ["Slug", "Kind", "Name", "Items"];
const SLUG = /^[a-z][a-z0-9-]*$/;
const ITEMS = /^#\d+(, #\d+)*$/;
const RULE_CELL = /^:?-+:?$/;

/** The one line of the text that is exactly `marker`, as a 0-based index; undefined when it is absent. */
function markerLine(
  lines: readonly string[],
  marker: string,
): number | undefined {
  const found = lines.flatMap((line, index) =>
    line.trim() === marker ? [index] : [],
  );
  if (found.length > 1) {
    throw new ProductsError(
      `${marker} appears ${found.length} times; each marker appears once in the context map.`,
    );
  }
  return found[0];
}

/** A table row's cells between its outer pipes, or undefined when the line is not a table row. */
function cellsOf(line: string): string[] | undefined {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) {
    return undefined;
  }
  return trimmed
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

/** The table's lines between the markers, each with its 1-based line number in the file. */
function bodyOf(text: string): { line: number; text: string }[] {
  const lines = text.split("\n").map((line) => line.replace(/\r$/, ""));
  const begin = markerLine(lines, BEGIN);
  const end = markerLine(lines, END);
  if (begin === undefined) {
    throw new ProductsError(
      "docs/domains/context-map.md has no <!-- products:begin --> line; the product table must sit between the products:begin and products:end markers.",
    );
  }
  if (end === undefined) {
    throw new ProductsError(
      "docs/domains/context-map.md has no <!-- products:end --> line; the product table must sit between the products:begin and products:end markers.",
    );
  }
  if (end < begin) {
    throw new ProductsError(
      "<!-- products:end --> comes before <!-- products:begin -->; the product table sits between them.",
    );
  }
  return lines
    .slice(begin + 1, end)
    .map((line, index) => ({ line: begin + 2 + index, text: line }))
    .filter((entry) => entry.text.trim() !== "");
}

/** Checks the header and the rule line under it; the data rows follow. */
function checkHeading(body: { line: number; text: string }[]): void {
  const header = body[0] === undefined ? undefined : cellsOf(body[0].text);
  if (header === undefined || header.join("|") !== HEADER.join("|")) {
    throw new ProductsError(
      "The product table header must be | Slug | Kind | Name | Items |, in that order.",
    );
  }
  const rule = body[1] === undefined ? undefined : cellsOf(body[1].text);
  if (rule === undefined || !rule.every((cell) => RULE_CELL.test(cell))) {
    throw new ProductsError(
      "The product table needs a | --- | rule line under its header.",
    );
  }
}

/** Reads one data row's fields, refusing a value the layout does not allow. */
function fieldsOf(entry: { line: number; text: string }): ProductRow {
  const cells = cellsOf(entry.text);
  if (cells === undefined) {
    throw new ProductsError(
      `Line ${entry.line} of the product table is not a table row; every row starts and ends with |.`,
    );
  }
  if (cells.length !== HEADER.length) {
    throw new ProductsError(
      `Row on line ${entry.line} of the product table has ${cells.length} cells; the layout has four: Slug, Kind, Name, Items.`,
    );
  }
  const [slug, kind, name, items] = cells as [string, string, string, string];
  if (!SLUG.test(slug)) {
    throw new ProductsError(
      `Slug "${slug}" on line ${entry.line} must match ^[a-z][a-z0-9-]*$; rename it in the product table.`,
    );
  }
  if (!(PRODUCT_KINDS as readonly string[]).includes(kind)) {
    throw new ProductsError(
      `Kind "${kind}" on line ${entry.line} is not one of domain, dormant, cross-domain, none.`,
    );
  }
  if (slug === "none" && kind !== "none") {
    throw new ProductsError(
      `Slug "none" on line ${entry.line} is reserved for kind none.`,
    );
  }
  if (kind === "none" && slug !== "none") {
    throw new ProductsError(
      `Kind "none" on line ${entry.line} is reserved for the slug none.`,
    );
  }
  if (name === "") {
    throw new ProductsError(
      `Name on line ${entry.line} is empty; give the product a name.`,
    );
  }
  if (items !== "none" && !ITEMS.test(items)) {
    throw new ProductsError(
      `Items "${items}" on line ${entry.line} must be none or #<number> entries separated by ", ".`,
    );
  }
  const numbers =
    items === "none"
      ? []
      : items.split(", ").map((item) => Number(item.slice(1)));
  return { slug, kind: kind as ProductKind, name, items: numbers };
}

/**
 * Reads the product table between its markers. Refuses a missing or repeated marker,
 * a header or rule line that is not the layout, a row that is not four cells, a slug
 * or kind outside its rule, a slug or issue that two rows both name, and an empty
 * table. Every refusal names the line it found.
 */
export function parseProductTable(text: string): ProductRow[] {
  const body = bodyOf(text);
  checkHeading(body);
  const rows = body.slice(2).map(fieldsOf);
  if (rows.length === 0) {
    throw new ProductsError(
      "The product table has no rows; it must list every domain and product.",
    );
  }
  const slugs = new Set<string>();
  const owner = new Map<number, string>();
  for (const row of rows) {
    if (slugs.has(row.slug)) {
      throw new ProductsError(
        `Slug "${row.slug}" appears in two rows; a slug appears in one row only.`,
      );
    }
    slugs.add(row.slug);
    for (const item of row.items) {
      const earlier = owner.get(item);
      if (earlier !== undefined) {
        throw new ProductsError(
          `#${item} appears in both ${earlier} and ${row.slug}; an item sits in one row only.`,
        );
      }
      owner.set(item, row.slug);
    }
  }
  return rows;
}
