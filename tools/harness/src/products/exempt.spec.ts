import { describe, expect, it } from "vitest";
import { ProductsError } from "./error.js";
import { parseExemptTable } from "./exempt.js";

const HEADER = "| Issue | Kind | Reason |";
const RULE = "| ----- | ---- | ------ |";

/** An exempt list as the context map lays it out: the markers, then one table. */
function block(...rows: string[]): string {
  return [
    "Some prose above the list.",
    "",
    "<!-- exempt:begin -->",
    "",
    HEADER,
    RULE,
    ...rows,
    "",
    "<!-- exempt:end -->",
    "",
    "Prose below the list.",
  ].join("\n");
}

describe("parseExemptTable", () => {
  it("reads each row's issue, kind and reason", () => {
    const rows = parseExemptTable(
      block(
        "| #1122 | grilling-source | Filed for a grilling session; specified by #1128 |",
        "| #1404 | delivery-rollup | Three gaps across Names and certificates, Host and node, Images |",
      ),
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
    expect(parseExemptTable(block())).toEqual([]);
  });

  it("reads only the list between the markers, never a table written in prose", () => {
    const text = [
      "| #9999 | concept | Not a row |",
      HEADER,
      RULE,
      "<!-- exempt:begin -->",
      HEADER,
      RULE,
      "| #1483 | concept | Lacks the concept label until #2285 adds it |",
      "<!-- exempt:end -->",
    ].join("\n");

    expect(parseExemptTable(text)).toEqual([
      {
        number: 1483,
        kind: "concept",
        reason: "Lacks the concept label until #2285 adds it",
      },
    ]);
  });
});

describe("parseExemptTable refusals", () => {
  it("refuses a file with no exempt:begin marker, and names the marker", () => {
    const text = block().replace("<!-- exempt:begin -->", "");

    expect(() => parseExemptTable(text)).toThrow(ProductsError);
    expect(() => parseExemptTable(text)).toThrow(/exempt:begin/);
  });

  it("refuses a file with no exempt:end marker, and names the marker", () => {
    const text = block().replace("<!-- exempt:end -->", "");

    expect(() => parseExemptTable(text)).toThrow(/exempt:end/);
  });

  it("refuses a header that is not | Issue | Kind | Reason |", () => {
    const text = block().replace(HEADER, "| Issue | Kind | Why |");

    expect(() => parseExemptTable(text)).toThrow(
      "The exempt list header must be | Issue | Kind | Reason |, in that order.",
    );
  });

  it("refuses an issue cell that is not #<number>, and names the line", () => {
    expect(() =>
      parseExemptTable(block("| 1122 | concept | Reason |")),
    ).toThrow(/Issue "1122" .* must be #<number>/);
  });

  it("refuses a kind outside grilling-source, delivery-rollup and concept", () => {
    expect(() =>
      parseExemptTable(block("| #1122 | rollup | Reason |")),
    ).toThrow(
      'Kind "rollup" on line 7 is not one of grilling-source, delivery-rollup, concept.',
    );
  });

  it("refuses a row with no reason", () => {
    expect(() =>
      parseExemptTable(block("| #1122 | grilling-source |  |")),
    ).toThrow(/Reason on line 7 is empty/);
  });

  it("refuses a row that is not three cells", () => {
    expect(() =>
      parseExemptTable(block("| #1122 | grilling-source | Reason | extra |")),
    ).toThrow(/has 4 cells; the layout has three: Issue, Kind, Reason/);
  });

  it("refuses an issue that two rows both name", () => {
    expect(() =>
      parseExemptTable(
        block(
          "| #1122 | grilling-source | Filed for a grilling session |",
          "| #1122 | concept | Same issue, second row |",
        ),
      ),
    ).toThrow("#1122 appears in two rows; an issue is exempt once.");
  });
});
