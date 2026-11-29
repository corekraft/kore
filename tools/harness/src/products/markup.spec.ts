import { describe, expect, it } from "vitest";
import { ProductsError } from "./error.js";
import { cellsOf, markedBlock } from "./markup.js";

describe("markedBlock", () => {
  it("returns the non-blank lines between the markers, each with its 1-based line number", () => {
    const text = [
      "prose",
      "<!-- demo:begin -->",
      "",
      "a",
      "b",
      "<!-- demo:end -->",
    ].join("\n");

    expect(markedBlock(text, "demo", "demo block")).toEqual([
      { line: 4, text: "a" },
      { line: 5, text: "b" },
    ]);
  });

  it("refuses a missing begin marker, naming it and the block it holds", () => {
    expect(() =>
      markedBlock("<!-- demo:end -->", "demo", "demo block"),
    ).toThrow(
      "docs/domains/context-map.md has no <!-- demo:begin --> line; the demo block must sit between the demo:begin and demo:end markers.",
    );
  });

  it("refuses a missing end marker, naming it", () => {
    expect(() =>
      markedBlock("<!-- demo:begin -->", "demo", "demo block"),
    ).toThrow(/has no <!-- demo:end --> line/);
  });

  it("refuses an end marker that comes before the begin marker", () => {
    const text = "<!-- demo:end -->\n<!-- demo:begin -->";

    expect(() => markedBlock(text, "demo", "demo block")).toThrow(
      ProductsError,
    );
    expect(() => markedBlock(text, "demo", "demo block")).toThrow(
      "<!-- demo:end --> comes before <!-- demo:begin -->; the demo block sits between them.",
    );
  });

  it("refuses a marker that appears twice, since each marker appears once", () => {
    const text = [
      "<!-- demo:begin -->",
      "<!-- demo:begin -->",
      "<!-- demo:end -->",
    ].join("\n");

    expect(() => markedBlock(text, "demo", "demo block")).toThrow(
      "<!-- demo:begin --> appears 2 times; each marker appears once in the context map.",
    );
  });
});

describe("cellsOf", () => {
  it("reads a table row's cells between its outer pipes, trimmed", () => {
    expect(cellsOf("|  a | b c |")).toEqual(["a", "b c"]);
  });

  it("returns undefined for a line that is not a table row", () => {
    expect(cellsOf("prose | not a row")).toBeUndefined();
    expect(cellsOf("| open only")).toBeUndefined();
  });
});
