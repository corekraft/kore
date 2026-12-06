import { describe, expect, it } from "vitest";
import { PAGE_CSP_TAG } from "./page-allow-list.js";
import { networkLoads, policyProblems } from "./page-network.js";

describe("a decision page holds no comment, declaration or processing instruction", () => {
  it.each([
    ["an html comment", "<!-- a note --><p>x</p>"],
    ["a comment that hides a tag", `<!--${PAGE_CSP_TAG}--><p>x</p>`],
    ["a processing instruction", '<?xml version="1.0"?><p>x</p>'],
    ["a cdata section", "<svg><![CDATA[x]]></svg>"],
  ])("refuses %s", (_name, html) => {
    expect(networkLoads(html)).toContainEqual(
      expect.stringContaining("comment, declaration or processing instruction"),
    );
  });

  it("refuses a page whose only policy meta sits in a comment, so the hidden tag cannot stand in for the real one", () => {
    const html = `<!--${PAGE_CSP_TAG}--><p>x</p>`;
    expect([...networkLoads(html), ...policyProblems(html)]).not.toEqual([]);
  });

  it("keeps the doctype, which every page starts with", () => {
    expect(networkLoads("<!doctype html><p>x</p>")).toEqual([]);
  });
});

describe("a decision page keeps every tag it closes well-formed", () => {
  it("refuses a closing tag that carries another tag, which the browser reads as text", () => {
    expect(
      networkLoads('</p <img src="https://example.com/a.png">'),
    ).not.toEqual([]);
  });

  it("refuses a closing tag with a stray slash, which the browser reads as a comment", () => {
    expect(networkLoads("</ p><p>x</p>")).not.toEqual([]);
  });

  it("allows a well-formed closing tag", () => {
    expect(networkLoads("<p>x</p>")).toEqual([]);
  });
});

describe("a decision page holds no tag inside an attribute, where the browser reads it as text", () => {
  it("refuses a < in an attribute value", () => {
    expect(networkLoads('<p title="<b>x</b>">y</p>')).toContainEqual(
      expect.stringContaining("holds a <"),
    );
  });

  it("refuses a < in an attribute name, which would hide a meta from the browser", () => {
    const html = `<p data-<meta http-equiv="Content-Security-Policy" content="x">y</p>`;
    expect(networkLoads(html)).toContainEqual(
      expect.stringContaining("holds a <"),
    );
  });

  it("refuses a Content-Security-Policy meta that a title attribute holds", () => {
    const html = `<p title='${PAGE_CSP_TAG}'>y</p>`;
    expect([...networkLoads(html), ...policyProblems(html)]).not.toEqual([]);
    expect(networkLoads(html)).toContainEqual(
      expect.stringContaining("holds a <"),
    );
  });
});

describe("a decision page holds a title as text, with no tag and a closing tag", () => {
  it("refuses a tag inside a title, which the browser reads as text", () => {
    expect(networkLoads(`<title>a${PAGE_CSP_TAG}</title>`)).toContainEqual(
      expect.stringContaining("title holds a tag"),
    );
  });

  it("refuses a title with no closing tag, which would hide the rest of the page", () => {
    expect(networkLoads("<title>Owner decisions")).toContainEqual(
      expect.stringContaining("title is not closed"),
    );
  });

  it("allows a closed title with text", () => {
    expect(networkLoads("<title>#3459 · Decisions</title>")).toEqual([]);
  });
});
