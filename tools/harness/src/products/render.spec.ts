import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderProductTable } from "./render.js";
import { parseProductTable, type ProductRow } from "./table.js";

const CONTEXT_MAP = join(
  import.meta.dirname,
  "../../../../docs/domains/context-map.md",
);
const BEGIN = "<!-- products:begin -->";
const END = "<!-- products:end -->";

function realBlock(): { text: string; file: string } {
  const file = readFileSync(CONTEXT_MAP, "utf8");
  const lines = file.split("\n");
  const begin = lines.indexOf(BEGIN);
  const end = lines.indexOf(END);
  return {
    text: lines.slice(begin, end + 1).join("\n"),
    file,
  };
}

describe("renderProductTable", () => {
  it("renders the rows of the real context map as the real block, byte for byte", () => {
    const { text, file } = realBlock();

    expect(renderProductTable(parseProductTable(file))).toBe(text);
  });

  it("renders a table the product table reader accepts again, with the same rows", () => {
    const { file } = realBlock();
    const rows = parseProductTable(file);

    expect(parseProductTable(renderProductTable(rows))).toEqual(rows);
  });

  it("pads each cell to the widest cell of its column, and rules each column with dashes", () => {
    const rows: ProductRow[] = [
      { slug: "images", kind: "domain", name: "Images", items: [1565, 1567] },
      { slug: "telemetry", kind: "dormant", name: "Telemetry", items: [] },
    ];

    expect(renderProductTable(rows)).toBe(
      [
        BEGIN,
        "",
        "| Slug      | Kind    | Name      | Items        |",
        "| --------- | ------- | --------- | ------------ |",
        "| images    | domain  | Images    | #1565, #1567 |",
        "| telemetry | dormant | Telemetry | none         |",
        "",
        END,
      ].join("\n"),
    );
  });

  it("renders an empty item list as none", () => {
    const rows: ProductRow[] = [
      { slug: "kore-api", kind: "domain", name: "Kore API", items: [] },
    ];

    expect(renderProductTable(rows)).toContain("| none  |");
  });

  it("keeps the rows in the order it is given them", () => {
    const rows: ProductRow[] = [
      { slug: "zeta", kind: "domain", name: "Zeta", items: [2] },
      { slug: "alpha", kind: "dormant", name: "Alpha", items: [1] },
    ];
    const lines = renderProductTable(rows).split("\n");

    expect(lines[4]).toMatch(/^\| zeta /);
    expect(lines[5]).toMatch(/^\| alpha /);
  });
});
