import type { ProductRow } from "./table.js";

const BEGIN = "<!-- products:begin -->";
const END = "<!-- products:end -->";
const HEADER = ["Slug", "Kind", "Name", "Items"] as const;

type Cells = readonly string[];

function itemsOf(row: ProductRow): string {
  return row.items.length === 0
    ? "none"
    : row.items.map((item) => `#${item}`).join(", ");
}

function cellsOf(row: ProductRow): Cells {
  return [row.slug, row.kind, row.name, itemsOf(row)];
}

function widthsOf(rows: readonly Cells[]): number[] {
  return HEADER.map((title, column) =>
    Math.max(
      title.length,
      ...rows.map((cells) => (cells[column] ?? "").length),
    ),
  );
}

function lineOf(cells: Cells, widths: readonly number[]): string {
  const padded = cells.map((cell, column) =>
    cell.padEnd(widths[column] ?? cell.length),
  );
  return `| ${padded.join(" | ")} |`;
}

export function renderProductTable(rows: readonly ProductRow[]): string {
  const body = rows.map(cellsOf);
  const widths = widthsOf(body);
  const rule = widths.map((width) => "-".repeat(width));
  return [
    BEGIN,
    "",
    lineOf(HEADER, widths),
    lineOf(rule, widths),
    ...body.map((cells) => lineOf(cells, widths)),
    "",
    END,
  ].join("\n");
}
