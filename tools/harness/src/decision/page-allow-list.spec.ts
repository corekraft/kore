import { describe, expect, it } from "vitest";
import { PAGE_ATTRIBUTES, PAGE_ELEMENTS } from "./page-allow-list.js";

const REFERENCE_ELEMENTS = [
  "a",
  "b",
  "body",
  "code",
  "defs",
  "div",
  "g",
  "h1",
  "h2",
  "h3",
  "head",
  "html",
  "i",
  "li",
  "line",
  "main",
  "marker",
  "meta",
  "p",
  "path",
  "pre",
  "rect",
  "span",
  "style",
  "svg",
  "table",
  "td",
  "text",
  "th",
  "title",
  "tr",
  "tspan",
  "ul",
];

const REFERENCE_ATTRIBUTES = [
  "class",
  "d",
  "fill",
  "font-size",
  "font-weight",
  "height",
  "id",
  "lang",
  "marker-end",
  "markerheight",
  "markerwidth",
  "opacity",
  "orient",
  "refx",
  "refy",
  "role",
  "rx",
  "stroke",
  "stroke-dasharray",
  "stroke-width",
  "text-anchor",
  "viewbox",
  "width",
  "x",
  "y",
];

const FORBIDDEN_NAMES = [
  "ping",
  "attributionsrc",
  "poster",
  "background",
  "srcdoc",
  "manifest",
  "formaction",
];

describe("the decision page allow-lists hold every name the reference page uses", () => {
  it.each(REFERENCE_ELEMENTS)("allows the <%s> element", (element) => {
    expect(PAGE_ELEMENTS.has(element)).toBe(true);
  });

  it.each(REFERENCE_ATTRIBUTES)("allows the %s attribute", (attribute) => {
    expect(PAGE_ATTRIBUTES.has(attribute)).toBe(true);
  });
});

describe("the decision page allow-lists hold no name that loads, sends or runs", () => {
  it.each(FORBIDDEN_NAMES)(
    "does not list %s as an element or an attribute",
    (name) => {
      expect(PAGE_ELEMENTS.has(name)).toBe(false);
      expect(PAGE_ATTRIBUTES.has(name)).toBe(false);
    },
  );

  it("lists no event handler, whether as an element or an attribute", () => {
    const names = [...PAGE_ELEMENTS, ...PAGE_ATTRIBUTES];
    expect(names.filter((name) => name.startsWith("on"))).toEqual([]);
  });
});
