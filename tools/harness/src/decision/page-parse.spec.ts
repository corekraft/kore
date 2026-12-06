import { describe, expect, it } from "vitest";
import { elementsIn, showElement, tagsIn } from "./page-parse.js";

describe("tagsIn reads a page's open and close tags in document order", () => {
  it("returns each open and close tag, in the order they appear", () => {
    expect(
      tagsIn("<html><head></head></html>").map(({ kind, name }) => [
        kind,
        name,
      ]),
    ).toEqual([
      ["open", "html"],
      ["open", "head"],
      ["close", "head"],
      ["close", "html"],
    ]);
  });

  it("lowercases tag and attribute names, and keeps each attribute value", () => {
    expect(tagsIn('<META CHARSET="utf-8">')).toEqual([
      {
        kind: "open",
        name: "meta",
        attributes: [{ key: "charset", value: "utf-8" }],
        selfClosing: false,
      },
    ]);
  });

  it("reads a quoted value that holds a > without ending the tag", () => {
    expect(tagsIn('<a title="x > y">')).toEqual([
      {
        kind: "open",
        name: "a",
        attributes: [{ key: "title", value: "x > y" }],
        selfClosing: false,
      },
    ]);
  });

  it("reads an attribute with no value as an empty value", () => {
    expect(tagsIn("<input disabled>")[0]?.attributes).toEqual([
      { key: "disabled", value: "" },
    ]);
  });

  it("marks a tag that ends in /> as self-closing, and one that does not as open", () => {
    const [selfClosing, open] = tagsIn(
      '<path d="M0 0"/><meta charset="utf-8">',
    );
    expect(selfClosing?.selfClosing).toBe(true);
    expect(open?.selfClosing).toBe(false);
  });

  it("reads a close tag by its name, with or without a space before its >", () => {
    expect(tagsIn("</DIV >")).toEqual([
      { kind: "close", name: "div", attributes: [], selfClosing: false },
    ]);
  });

  it("reads no tag from a < followed by a space or a digit, only text", () => {
    expect(tagsIn("a < b and 1 <2 and c <").map(({ kind }) => kind)).toEqual([
      "text",
    ]);
  });
});

describe("tagsIn reads the text between tags", () => {
  it("reads the text between tags as one text token, and skips whitespace-only runs", () => {
    expect(
      tagsIn('<head>\n  hi <meta charset="utf-8">\n</head>').map(
        ({ kind, name }) => [kind, name],
      ),
    ).toEqual([
      ["open", "head"],
      ["text", ""],
      ["open", "meta"],
      ["close", "head"],
    ]);
  });

  it("reads text after the last tag as text", () => {
    expect(tagsIn("<p>a</p>tail").map(({ kind }) => kind)).toEqual([
      "open",
      "text",
      "close",
      "text",
    ]);
  });

  it("reads a doctype as one doctype token, and as no text", () => {
    expect(tagsIn("<!doctype html>\n<html>").map(({ kind }) => kind)).toEqual([
      "doctype",
      "open",
    ]);
  });

  it("reads a comment as one comment token, and does not read the tags it hides", () => {
    expect(
      tagsIn('<!-- <meta http-equiv="x"> --><html>').map(({ kind, name }) => [
        kind,
        name,
      ]),
    ).toEqual([
      ["comment", ""],
      ["open", "html"],
    ]);
  });

  it("reads an unclosed comment to the end of the page as one comment token", () => {
    expect(tagsIn("<!-- <p>").map(({ kind }) => kind)).toEqual(["comment"]);
  });

  it("reads a < and a comment opener inside a quoted attribute as the tag's value", () => {
    expect(
      tagsIn('<a title="<!-- x">').map(({ kind, attributes }) => [
        kind,
        attributes,
      ]),
    ).toEqual([["open", [{ key: "title", value: "<!-- x" }]]]);
  });
});

describe("elementsIn reads the open tags only", () => {
  it("returns each open tag and no close tag", () => {
    expect(elementsIn("<p>a</p><br>").map(({ name }) => name)).toEqual([
      "p",
      "br",
    ]);
  });

  it("returns no element for a page with only close tags", () => {
    expect(elementsIn("</p></div>")).toEqual([]);
  });
});

describe("showElement names an element with its attributes, as written", () => {
  it("shows the name and each attribute in its quotes", () => {
    const [element] = elementsIn(
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">',
    );
    expect(element).toBeDefined();
    expect(showElement(element ?? { name: "", attributes: [] })).toBe(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'">`,
    );
  });

  it("shows a bare element as its name between angle brackets", () => {
    expect(showElement({ name: "main", attributes: [] })).toBe("<main>");
  });
});
