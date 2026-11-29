import { describe, expect, it } from "vitest";
import { ProductsError } from "./error.js";
import { parseProductTable } from "./table.js";

const HEADER = "| Slug | Kind | Name | Items |";
const RULE = "| ---- | ---- | ---- | ----- |";

/** A products block as the context map lays it out: the markers, then one table. */
function block(...rows: string[]): string {
  return [
    "Some prose above the table.",
    "",
    "<!-- products:begin -->",
    "",
    HEADER,
    RULE,
    ...rows,
    "",
    "<!-- products:end -->",
    "",
    "Prose below the table.",
  ].join("\n");
}

describe("parseProductTable", () => {
  it("reads each row's slug, kind, name and items in the four-column layout", () => {
    const rows = parseProductTable(
      block(
        "| images | domain | Images: supply and trust | #1565, #1567 |",
        "| telemetry | dormant | Telemetry | none |",
      ),
    );

    expect(rows).toEqual([
      {
        slug: "images",
        kind: "domain",
        name: "Images: supply and trust",
        items: [1565, 1567],
      },
      { slug: "telemetry", kind: "dormant", name: "Telemetry", items: [] },
    ]);
  });

  it("reads only the table between the markers, never a table written in prose", () => {
    const text = [
      "| ghost | domain | Not a row | #9999 |",
      HEADER,
      RULE,
      "<!-- products:begin -->",
      HEADER,
      RULE,
      "| images | domain | Images | #1 |",
      "<!-- products:end -->",
    ].join("\n");

    expect(parseProductTable(text)).toEqual([
      { slug: "images", kind: "domain", name: "Images", items: [1] },
    ]);
  });
});

describe("parseProductTable refusals", () => {
  it("refuses a file with no products:begin marker, and names the marker", () => {
    expect(() =>
      parseProductTable("| images | domain | Images | none |"),
    ).toThrow(
      new ProductsError(
        "docs/domains/context-map.md has no <!-- products:begin --> line; the product table must sit between the products:begin and products:end markers.",
      ),
    );
  });

  it("refuses a marker that appears twice", () => {
    const text = `${block("| images | domain | Images | none |")}\n<!-- products:end -->`;

    expect(() => parseProductTable(text)).toThrow(
      "<!-- products:end --> appears 2 times; each marker appears once in the context map.",
    );
  });

  it("refuses a header that is not Slug, Kind, Name, Items", () => {
    const text = block("| images | domain | Images | none |").replace(
      HEADER,
      "| Slug | Kind | Items | Name |",
    );

    expect(() => parseProductTable(text)).toThrow(
      "The product table header must be | Slug | Kind | Name | Items |, in that order.",
    );
  });

  it("refuses a row that does not have four columns, and names the line", () => {
    expect(() =>
      parseProductTable(block("| images | domain | Images | none | extra |")),
    ).toThrow(
      "Row on line 7 of the product table has 5 cells; the layout has four: Slug, Kind, Name, Items.",
    );
  });
});

describe("parseProductTable slugs, kinds and items", () => {
  it("refuses a slug that is not lowercase kebab-case", () => {
    expect(() =>
      parseProductTable(block("| Images_Supply | domain | Images | none |")),
    ).toThrow(
      'Slug "Images_Supply" on line 7 must match ^[a-z][a-z0-9-]*$; rename it in the product table.',
    );
  });

  it("refuses a kind outside domain, dormant, cross-domain and none", () => {
    expect(() =>
      parseProductTable(block("| images | lane | Images | none |")),
    ).toThrow(
      'Kind "lane" on line 7 is not one of domain, dormant, cross-domain, none.',
    );
  });

  it("refuses an items cell that is neither none nor a list of #numbers", () => {
    expect(() =>
      parseProductTable(block("| images | domain | Images | #1565 1567 |")),
    ).toThrow(
      'Items "#1565 1567" on line 7 must be none or #<number> entries separated by ", ".',
    );
  });

  it("refuses an issue number that two rows both claim", () => {
    expect(() =>
      parseProductTable(
        block(
          "| images | domain | Images | #1565 |",
          "| secrets | domain | Secrets | #1565 |",
        ),
      ),
    ).toThrow(
      "#1565 appears in both images and secrets; an item sits in one row only.",
    );
  });

  it("refuses a slug that two rows both name", () => {
    expect(() =>
      parseProductTable(
        block(
          "| images | domain | Images | none |",
          "| images | dormant | Again | none |",
        ),
      ),
    ).toThrow(
      'Slug "images" appears in two rows; a slug appears in one row only.',
    );
  });

  it("refuses the none slug unless its kind is none, and a none kind without the none slug", () => {
    expect(() =>
      parseProductTable(block("| none | domain | No product yet | #1566 |")),
    ).toThrow('Slug "none" on line 7 is reserved for kind none.');
    expect(() =>
      parseProductTable(block("| images | none | Images | none |")),
    ).toThrow('Kind "none" on line 7 is reserved for the slug none.');
  });

  it("refuses a table with no rows", () => {
    expect(() => parseProductTable(block())).toThrow(
      "The product table has no rows; it must list every domain and product.",
    );
  });
});
