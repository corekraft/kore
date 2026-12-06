import { describe, expect, it } from "vitest";
import { markupProblems } from "./page-markup.js";

const PLAIN_PAGE =
  "<!doctype html><html><head><title>Kore · Owner decision</title></head><body><p>a</p></body></html>";

describe("markupProblems accepts a plain page", () => {
  it("passes a doctype, tags, text and a closed title", () => {
    expect(markupProblems(PLAIN_PAGE)).toEqual([]);
  });
});

describe("markupProblems refuses a comment, a declaration or a processing instruction", () => {
  it.each([
    ["an html comment", "<!-- a note --><p>a</p>"],
    ["an entity declaration", '<!ENTITY x "y"><p>a</p>'],
    ["a processing instruction", '<?xml version="1.0"?><p>a</p>'],
  ])("refuses %s", (_, html) => {
    expect(markupProblems(html)).toEqual([
      expect.stringContaining("comment, declaration or processing instruction"),
    ]);
  });
});

describe("markupProblems refuses a closing tag that is not a plain </name>", () => {
  it.each([
    ["a space after the slash", "<p>a</ p>"],
    ["an attribute on the closing tag", '<p>a</p class="x">'],
  ])("refuses %s", (_, html) => {
    expect(markupProblems(html)).toEqual([
      expect.stringContaining("closing tag that is not a plain </name>"),
    ]);
  });

  it("accepts a plain closing tag with a space before its >", () => {
    expect(markupProblems("<p>a</p >")).toEqual([]);
  });
});

describe("markupProblems refuses a title that holds a tag or is not closed", () => {
  it("refuses a tag inside a title", () => {
    expect(markupProblems("<title>a<b>c</b></title>")).toEqual([
      "a title holds a tag, which the page does not allow",
    ]);
  });

  it("refuses a title with no closing tag, so the rest of the page would read as its text", () => {
    expect(markupProblems("<title>Kore")).toEqual([
      "a title is not closed, so the rest of the page would read as its text",
    ]);
  });

  it("accepts a title with text and a closing tag", () => {
    expect(markupProblems("<title>Kore · decision #3459</title>")).toEqual([]);
  });
});
