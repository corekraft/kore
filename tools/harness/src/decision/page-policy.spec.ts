import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PAGE_CSP,
  PAGE_CSP_HTTP_EQUIV,
  PAGE_CSP_TAG,
} from "./page-allow-list.js";
import { type Attribute, type Tag, tagsIn } from "./page-parse.js";
import { policyProblems } from "./page-policy.js";
import { PAGE_START } from "./page-start.js";

vi.mock("./page-parse.js", () => ({ tagsIn: vi.fn() }));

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
const PAGE = [
  DOCTYPE,
  HTML,
  HEAD,
  CHARSET,
  VIEWPORT,
  POLICY,
  close("head"),
  BODY,
  close("body"),
  close("html"),
];

function problemsFor(tags: readonly Tag[]): string[] {
  vi.mocked(tagsIn).mockReturnValue([...tags]);
  return policyProblems("<page>");
}

beforeEach(() => {
  vi.mocked(tagsIn).mockReset();
});

describe("the policy meta must be present exactly once", () => {
  it("refuses a page with no policy meta, and says the page must start with the required start", () => {
    const problems = problemsFor([DOCTYPE, HTML, HEAD, close("head")]);
    expect(problems).toEqual([
      expect.stringContaining("the page has no Content-Security-Policy meta"),
    ]);
    expect(problems).toEqual([expect.stringContaining(PAGE_START)]);
    expect(problems).toEqual([expect.stringContaining(PAGE_CSP_TAG)]);
  });

  it("refuses two policy metas, says to keep exactly one, and shows the start", () => {
    const problems = problemsFor([
      DOCTYPE,
      HTML,
      HEAD,
      POLICY,
      POLICY,
      close("head"),
    ]);
    expect(problems).toEqual([
      expect.stringContaining("2 Content-Security-Policy metas"),
    ]);
    expect(problems).toEqual([expect.stringContaining("keep exactly one")]);
    expect(problems).toEqual([expect.stringContaining(PAGE_START)]);
  });

  it("counts a policy meta whose content is not exact as no policy meta", () => {
    const weak = open("meta", [
      { key: "http-equiv", value: PAGE_CSP_HTTP_EQUIV },
      { key: "content", value: "default-src *" },
    ]);
    expect(problemsFor([DOCTYPE, HTML, HEAD, weak, close("head")])).toEqual([
      expect.stringContaining("the page has no Content-Security-Policy meta"),
    ]);
  });
});

describe("a page passes when its start and its skeleton are right", () => {
  it("returns no problem for the required start and one of each element", () => {
    expect(problemsFor(PAGE)).toEqual([]);
  });

  it("returns the start problem first, then the skeleton problem", () => {
    const problems = problemsFor([
      DOCTYPE,
      HTML,
      TEXT,
      HEAD,
      POLICY,
      close("head"),
      TEXT,
      BODY,
    ]);
    expect(problems).toEqual([
      expect.stringContaining("text comes where the page needs <head>"),
      expect.stringContaining("text comes between </head> and <body>"),
    ]);
  });

  it("returns only the skeleton problem when the start is right", () => {
    expect(
      problemsFor([...PAGE.slice(0, -1), BODY, close("body"), close("html")]),
    ).toEqual([expect.stringContaining("2 <body> start tags")]);
  });
});
