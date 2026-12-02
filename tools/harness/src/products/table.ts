import { ProductsError } from "./error.js";
import { cellsOf, markedBlock, type MarkedLine } from "./markup.js";

export const PRODUCT_KINDS = [
  "domain",
  "dormant",
  "cross-domain",
  "none",
] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

export interface ProductRow {
  slug: string;
  kind: ProductKind;
  name: string;
  items: number[];
}

const HEADER = ["Slug", "Kind", "Name", "Items"];
const SLUG = /^[a-z][a-z0-9-]*$/;
const ITEMS = /^#\d+(, #\d+)*$/;
const RULE_CELL = /^:?-+:?$/;

function checkHeading(body: MarkedLine[]): void {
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

function fieldsOf(entry: MarkedLine): ProductRow {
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

export function parseProductTable(text: string): ProductRow[] {
  const body = markedBlock(text, "products", "product table");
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
