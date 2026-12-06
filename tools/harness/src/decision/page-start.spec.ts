import { describe, expect, it } from "vitest";
import { PAGE_CSP, PAGE_CSP_HTTP_EQUIV } from "./page-allow-list.js";
import {
  PAGE_START,
  isExactPolicy,
  isPolicyMeta,
  isViewport,
  skeletonProblems,
  startProblem,
} from "./page-start.js";
import type { Attribute, Tag } from "./page-parse.js";

const open = (
  name: string,
  attributes: readonly Attribute[] = [],
  selfClosing = false,
): Tag => ({ kind: "open", name, attributes, selfClosing });

const close = (name: string): Tag => ({
  kind: "close",
  name,
  attributes: [],
  selfClosing: false,
});

const DOCTYPE: Tag = {
  kind: "doctype",
  name: "doctype",
  attributes: [],
  selfClosing: false,
};
const COMMENT: Tag = {
  kind: "comment",
  name: "",
  attributes: [],
  selfClosing: false,
};
const TEXT: Tag = {
  kind: "text",
  name: "",
  attributes: [],
  selfClosing: false,
};
const HTML = open("html", [{ key: "lang", value: "en" }]);
const HEAD = open("head");
const BODY = open("body");
const CHARSET = open("meta", [{ key: "charset", value: "utf-8" }], true);
const VIEWPORT = open(
  "meta",
  [
    { key: "name", value: "viewport" },
    { key: "content", value: "width=device-width, initial-scale=1" },
  ],
  true,
);
const POLICY = open(
  "meta",
  [
    { key: "http-equiv", value: PAGE_CSP_HTTP_EQUIV },
    { key: "content", value: PAGE_CSP },
  ],
  true,
);
const START = [DOCTYPE, HTML, HEAD, CHARSET, VIEWPORT, POLICY];
const TAIL = [close("head"), BODY, close("body"), close("html")];

describe("the policy meta is recognised by its name and exact content", () => {
  it("treats a meta with the policy's http-equiv as a policy meta, and no other element as one", () => {
    expect(isPolicyMeta(POLICY)).toBe(true);
    expect(isPolicyMeta(open("link"))).toBe(false);
    expect(isPolicyMeta(CHARSET)).toBe(false);
  });

  it("counts only the policy meta with the exact content as the exact policy", () => {
    expect(isExactPolicy(POLICY)).toBe(true);
    expect(
      isExactPolicy(
        open("meta", [
          { key: "http-equiv", value: PAGE_CSP_HTTP_EQUIV },
          { key: "content", value: "default-src *" },
        ]),
      ),
    ).toBe(false);
  });

  it("treats a meta named viewport as the viewport, whatever its case or spacing", () => {
    expect(isViewport(VIEWPORT)).toBe(true);
    expect(
      isViewport(open("meta", [{ key: "name", value: "  VIEWPORT " }])),
    ).toBe(true);
    expect(isViewport(CHARSET)).toBe(false);
  });
});

describe("the page starts with the doctype, html, head, the meta pair, then the policy", () => {
  it("accepts the required start, charset then viewport, then the policy", () => {
    expect(startProblem([...START, ...TAIL])).toBeUndefined();
  });

  it("accepts the viewport before the charset, since either may come first", () => {
    expect(
      startProblem([DOCTYPE, HTML, HEAD, VIEWPORT, CHARSET, POLICY]),
    ).toBeUndefined();
  });

  it("accepts the policy alone after head, since the meta pair is optional", () => {
    expect(startProblem([DOCTYPE, HTML, HEAD, POLICY])).toBeUndefined();
  });

  it("accepts an html start tag with no attributes at all", () => {
    expect(startProblem([DOCTYPE, open("html"), HEAD, POLICY])).toBeUndefined();
  });

  it("refuses an html start tag with an attribute other than lang, and shows the start", () => {
    const problem = startProblem([
      DOCTYPE,
      open("html", [{ key: "class", value: "x" }]),
      HEAD,
      POLICY,
    ]);
    expect(problem).toContain(`<html class="x">`);
    expect(problem).toContain(PAGE_START);
  });
});

describe("the start refuses an element or an empty body before head", () => {
  it.each([
    ["a br", open("br", [], true)],
    ["an hr", open("hr", [], true)],
    ["a div", open("div")],
    ["an empty body", open("body")],
  ])(
    "refuses %s before head, since browsers start the body there and ignore the head",
    (_, shape) => {
      const problem = startProblem([
        DOCTYPE,
        HTML,
        shape,
        ...(shape.name === "body" ? [close("body")] : []),
        HEAD,
        CHARSET,
        VIEWPORT,
        POLICY,
      ]);
      expect(problem).toContain(`<${shape.name}>`);
      expect(problem).toContain(PAGE_START);
    },
  );

  it("refuses text before head, and names the text", () => {
    const problem = startProblem([DOCTYPE, HTML, TEXT, HEAD, POLICY]);
    expect(problem).toContain("text comes where the page needs <head>");
    expect(problem).toContain(PAGE_START);
  });

  it("refuses a policy meta that comes after the head's other elements, since they are not the start", () => {
    const problem = startProblem([
      DOCTYPE,
      HTML,
      HEAD,
      open("title"),
      close("title"),
      POLICY,
    ]);
    expect(problem).toContain("<title> comes where the page needs");
  });
});

describe("the start refuses a comment, a second doctype, head or charset before the policy meta", () => {
  it("refuses a comment before the policy meta, and names the comment", () => {
    const problem = startProblem([DOCTYPE, HTML, HEAD, COMMENT, POLICY]);
    expect(problem).toContain("a comment comes where the page needs");
    expect(problem).toContain(PAGE_START);
  });

  it("refuses a comment before the doctype", () => {
    expect(startProblem([COMMENT, DOCTYPE, HTML, HEAD, POLICY])).toContain(
      "a comment comes where the page needs <!doctype html>",
    );
  });

  it("refuses a second doctype before the policy meta", () => {
    const problem = startProblem([DOCTYPE, DOCTYPE, HTML, HEAD, POLICY]);
    expect(problem).toContain("a doctype comes where the page needs <html");
    expect(problem).toContain(PAGE_START);
  });

  it("refuses a second head before the policy meta, and shows the start", () => {
    const problem = startProblem([DOCTYPE, HTML, HEAD, CHARSET, HEAD, POLICY]);
    expect(problem).toContain("<head> comes where the page needs");
    expect(problem).toContain(PAGE_START);
  });

  it("refuses a second charset meta, since each of the meta pair comes at most once", () => {
    expect(
      startProblem([DOCTYPE, HTML, HEAD, CHARSET, CHARSET, POLICY]),
    ).toContain(`<meta charset="utf-8"> comes where the page needs`);
  });
});

describe("the start refuses a page missing its doctype, html or head", () => {
  it("refuses a page with no html start tag, and says the page has no html", () => {
    const problem = startProblem([DOCTYPE, HEAD, POLICY]);
    expect(problem).toContain("the page has no <html> start tag");
    expect(problem).toContain(PAGE_START);
  });

  it("refuses a page with no head start tag, and says the page has no head", () => {
    const problem = startProblem([DOCTYPE, HTML, BODY, close("body"), POLICY]);
    expect(problem).toContain("the page has no <head> start tag");
    expect(problem).toContain(PAGE_START);
  });

  it("refuses a page with no doctype, and names the html that came first", () => {
    expect(startProblem([HTML, HEAD, POLICY])).toContain(
      `<html lang="en"> comes where the page needs <!doctype html>`,
    );
  });
});

describe("the page's skeleton has one html, one head and one body, with nothing between </head> and <body>", () => {
  it("accepts one of each, with only whitespace between </head> and <body>", () => {
    expect(skeletonProblems([...START, ...TAIL])).toEqual([]);
  });

  it.each([
    ["html", [HTML, close("html")], [close("html"), HTML, close("html")]],
    ["head", [HEAD, close("head")], [close("head"), HEAD, close("head")]],
    ["body", [BODY, close("body")], [close("body"), BODY, close("body")]],
  ])(
    "refuses a second %s start tag, anywhere in the page",
    (name, _, extra) => {
      const problems = skeletonProblems([...START, ...TAIL, ...extra]);
      expect(problems).toEqual([
        expect.stringContaining(`2 <${name}> start tags`),
      ]);
    },
  );

  it("refuses text between </head> and <body>, since browsers start the body there", () => {
    expect(
      skeletonProblems([
        DOCTYPE,
        HTML,
        HEAD,
        POLICY,
        close("head"),
        TEXT,
        BODY,
      ]),
    ).toEqual([
      expect.stringContaining("text comes between </head> and <body>"),
    ]);
  });

  it("refuses an element between </head> and <body>, and names it", () => {
    expect(
      skeletonProblems([
        DOCTYPE,
        HTML,
        HEAD,
        POLICY,
        close("head"),
        open("div"),
        close("div"),
        BODY,
      ]),
    ).toEqual([
      expect.stringContaining("<div> comes between </head> and <body>"),
    ]);
  });

  it("accepts a page with no body start tag, since nothing sits between </head> and a body", () => {
    expect(
      skeletonProblems([
        DOCTYPE,
        HTML,
        HEAD,
        POLICY,
        close("head"),
        close("html"),
      ]),
    ).toEqual([]);
  });
});
