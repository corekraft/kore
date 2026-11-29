import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProductsError } from "./error.js";
import { parseExemptTable } from "./exempt.js";
import { cellsOf, markedBlock, type MarkedLine } from "./markup.js";

vi.mock("./markup.js", () => ({
  cellsOf: vi.fn(),
  markedBlock: vi.fn(),
}));

const HEADER = "| Issue | Kind | Reason |";
const RULE = "| ----- | ---- | ------ |";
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

/** The marked lines the block reader hands the parser: the header, the rule, then each row from line 7. */
function block(...rows: string[]): MarkedLine[] {
  return [
    { line: 5, text: HEADER },
    { line: 6, text: RULE },
    ...rows.map((text, index) => ({ line: 7 + index, text })),
  ];
}

/** Parses a list whose marked block holds the given rows, as the block reader returns it. */
function parse(...rows: string[]) {
  vi.mocked(markedBlock).mockReturnValue(block(...rows));
  return parseExemptTable(CONTEXT_MAP);
}

beforeEach(() => {
  vi.mocked(cellsOf).mockImplementation(cellsOfLine);
});

describe("parseExemptTable", () => {
  it("reads each row's issue, kind and reason", () => {
    const rows = parse(
      "| #1122 | grilling-source | Filed for a grilling session; specified by #1128 |",
      "| #1404 | delivery-rollup | Three gaps across Names and certificates, Host and node, Images |",
    );

    expect(rows).toEqual([
      {
        number: 1122,
        kind: "grilling-source",
        reason: "Filed for a grilling session; specified by #1128",
      },
      {
        number: 1404,
        kind: "delivery-rollup",
        reason:
          "Three gaps across Names and certificates, Host and node, Images",
      },
    ]);
  });

  it("reads an empty list as exempting nothing", () => {
    expect(parse()).toEqual([]);
  });

  it("asks the block reader for the exempt block by name, and parses only what it returns", () => {
    parse("| #1483 | concept | Lacks the concept label until #2285 adds it |");

    expect(markedBlock).toHaveBeenCalledWith(
      CONTEXT_MAP,
      "exempt",
      "exempt list",
    );
    expect(parseExemptTable(CONTEXT_MAP)).toEqual([
      {
        number: 1483,
        kind: "concept",
        reason: "Lacks the concept label until #2285 adds it",
      },
    ]);
  });

  it("propagates a refusal the block reader makes, such as a missing marker", () => {
    vi.mocked(markedBlock).mockImplementation(() => {
      throw new ProductsError(
        "docs/domains/context-map.md has no <!-- exempt:begin --> line.",
      );
    });

    expect(() => parseExemptTable(CONTEXT_MAP)).toThrow(ProductsError);
    expect(() => parseExemptTable(CONTEXT_MAP)).toThrow(/exempt:begin/);
  });
});

describe("parseExemptTable refusals", () => {
  it("refuses a header that is not | Issue | Kind | Reason |", () => {
    vi.mocked(markedBlock).mockReturnValue([
      { line: 5, text: "| Issue | Kind | Why |" },
      { line: 6, text: RULE },
    ]);

    expect(() => parseExemptTable(CONTEXT_MAP)).toThrow(
      "The exempt list header must be | Issue | Kind | Reason |, in that order.",
    );
  });

  it("refuses an issue cell that is not #<number>, and names the line", () => {
    expect(() => parse("| 1122 | concept | Reason |")).toThrow(
      /Issue "1122" .* must be #<number>/,
    );
  });

  it("refuses a kind outside grilling-source, delivery-rollup and concept", () => {
    expect(() => parse("| #1122 | rollup | Reason |")).toThrow(
      'Kind "rollup" on line 7 is not one of grilling-source, delivery-rollup, concept.',
    );
  });

  it("refuses a row with no reason", () => {
    expect(() => parse("| #1122 | grilling-source |  |")).toThrow(
      /Reason on line 7 is empty/,
    );
  });

  it("refuses a row that is not three cells", () => {
    expect(() => parse("| #1122 | grilling-source | Reason | extra |")).toThrow(
      /has 4 cells; the layout has three: Issue, Kind, Reason/,
    );
  });

  it("refuses an issue that two rows both name", () => {
    expect(() =>
      parse(
        "| #1122 | grilling-source | Filed for a grilling session |",
        "| #1122 | concept | Same issue, second row |",
      ),
    ).toThrow("#1122 appears in two rows; an issue is exempt once.");
  });
});
