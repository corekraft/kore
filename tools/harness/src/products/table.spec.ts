import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProductsError } from "./error.js";
import { cellsOf, markedBlock, type MarkedLine } from "./markup.js";
import { parseProductTable } from "./table.js";

vi.mock("./markup.js", () => ({
  cellsOf: vi.fn(),
  markedBlock: vi.fn(),
}));

const HEADER = "| Slug | Kind | Name | Items |";
const RULE = "| ---- | ---- | ---- | ----- |";
const CONTEXT_MAP =
  "the context map text, which the mocked block reader ignores";

/** A table line's cells, split on its pipes: the double the mocked cellsOf answers with. */
function cellsOfLine(line: string): string[] | undefined {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) {
    return undefined;
  }
  return trimmed
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

/** The marked lines of a products block with the given header: the header, the rule, then each row from line 7. */
function linesWith(header: string, ...rows: string[]): MarkedLine[] {
  return [
    { line: 5, text: header },
    { line: 6, text: RULE },
    ...rows.map((text, index) => ({ line: 7 + index, text })),
  ];
}

/** Parses a products table whose marked block holds the given rows, as the block reader returns it. */
function parse(...rows: string[]) {
  vi.mocked(markedBlock).mockReturnValue(linesWith(HEADER, ...rows));
  return parseProductTable(CONTEXT_MAP);
}

beforeEach(() => {
  vi.mocked(cellsOf).mockImplementation(cellsOfLine);
});

describe("parseProductTable", () => {
  it("reads each row's slug, kind, name and items in the four-column layout", () => {
    const rows = parse(
      "| images | domain | Images: supply and trust | #1565, #1567 |",
      "| telemetry | dormant | Telemetry | none |",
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

  it("asks the block reader for the products block by name, and parses only the lines it returns", () => {
    parse("| images | domain | Images | #1 |");

    expect(markedBlock).toHaveBeenCalledWith(
      CONTEXT_MAP,
      "products",
      "product table",
    );
    expect(parseProductTable(CONTEXT_MAP)).toEqual([
      { slug: "images", kind: "domain", name: "Images", items: [1] },
    ]);
  });

  it("propagates a refusal the block reader makes, such as a missing marker", () => {
    vi.mocked(markedBlock).mockImplementation(() => {
      throw new ProductsError(
        "docs/domains/context-map.md has no <!-- products:begin --> line.",
      );
    });

    expect(() => parseProductTable(CONTEXT_MAP)).toThrow(ProductsError);
    expect(() => parseProductTable(CONTEXT_MAP)).toThrow(/products:begin/);
  });
});

describe("parseProductTable refusals", () => {
  it("refuses a header that is not Slug, Kind, Name, Items", () => {
    vi.mocked(markedBlock).mockReturnValue(
      linesWith(
        "| Slug | Kind | Items | Name |",
        "| images | domain | Images | none |",
      ),
    );

    expect(() => parseProductTable(CONTEXT_MAP)).toThrow(
      "The product table header must be | Slug | Kind | Name | Items |, in that order.",
    );
  });

  it("refuses a row that does not have four columns, and names the line", () => {
    expect(() => parse("| images | domain | Images | none | extra |")).toThrow(
      "Row on line 7 of the product table has 5 cells; the layout has four: Slug, Kind, Name, Items.",
    );
  });
});

describe("parseProductTable slugs, kinds and items", () => {
  it("refuses a slug that is not lowercase kebab-case", () => {
    expect(() => parse("| Images_Supply | domain | Images | none |")).toThrow(
      'Slug "Images_Supply" on line 7 must match ^[a-z][a-z0-9-]*$; rename it in the product table.',
    );
  });

  it("refuses a kind outside domain, dormant, cross-domain and none", () => {
    expect(() => parse("| images | lane | Images | none |")).toThrow(
      'Kind "lane" on line 7 is not one of domain, dormant, cross-domain, none.',
    );
  });

  it("refuses an items cell that is neither none nor a list of #numbers", () => {
    expect(() => parse("| images | domain | Images | #1565 1567 |")).toThrow(
      'Items "#1565 1567" on line 7 must be none or #<number> entries separated by ", ".',
    );
  });

  it("refuses an issue number that two rows both claim", () => {
    expect(() =>
      parse(
        "| images | domain | Images | #1565 |",
        "| secrets | domain | Secrets | #1565 |",
      ),
    ).toThrow(
      "#1565 appears in both images and secrets; an item sits in one row only.",
    );
  });

  it("refuses a slug that two rows both name", () => {
    expect(() =>
      parse(
        "| images | domain | Images | none |",
        "| images | dormant | Again | none |",
      ),
    ).toThrow(
      'Slug "images" appears in two rows; a slug appears in one row only.',
    );
  });

  it("refuses the none slug unless its kind is none, and a none kind without the none slug", () => {
    expect(() => parse("| none | domain | No product yet | #1566 |")).toThrow(
      'Slug "none" on line 7 is reserved for kind none.',
    );
    expect(() => parse("| images | none | Images | none |")).toThrow(
      'Kind "none" on line 7 is reserved for the slug none.',
    );
  });

  it("refuses a table with no rows", () => {
    expect(() => parse()).toThrow(
      "The product table has no rows; it must list every domain and product.",
    );
  });
});
