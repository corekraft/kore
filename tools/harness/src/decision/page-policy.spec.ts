import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PAGE_CSP,
  PAGE_CSP_HTTP_EQUIV,
  PAGE_CSP_TAG,
} from "./page-allow-list.js";
import { type Attribute, type Tag, tagsIn } from "./page-parse.js";
import { isPolicyMeta, isViewport, policyProblems } from "./page-policy.js";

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
const HTML = open("html");
const HEAD = open("head");
const BODY = open("body");
const TITLE = [open("title"), close("title")];
const STYLE = [open("style"), close("style")];
const TEXT: Tag = {
  kind: "text",
  name: "",
  attributes: [],
  selfClosing: false,
};

function problemsFor(tags: readonly Tag[]): string[] {
  vi.mocked(tagsIn).mockReturnValue([...tags]);
  return policyProblems("<page>");
}

const ORDER_WORDS = ["charset", "viewport", "head"];

beforeEach(() => {
  vi.mocked(tagsIn).mockReset();
});

describe("the policy meta is recognised by its name and exact content", () => {
  it("treats a meta with the policy's http-equiv as a policy meta, and no other element as one", () => {
    expect(isPolicyMeta(POLICY)).toBe(true);
    expect(isPolicyMeta(open("link"))).toBe(false);
    expect(isPolicyMeta(CHARSET)).toBe(false);
  });

  it("treats a meta named viewport as the viewport, whatever its case or spacing", () => {
    expect(isViewport(VIEWPORT)).toBe(true);
    expect(
      isViewport(open("meta", [{ key: "name", value: "  VIEWPORT " }])),
    ).toBe(true);
    expect(isViewport(CHARSET)).toBe(false);
  });
});

describe("the policy meta is accepted when it sits in head in the stated order", () => {
  it("accepts charset, viewport, the policy, then the title and style", () => {
    expect(
      problemsFor([
        HTML,
        HEAD,
        CHARSET,
        VIEWPORT,
        POLICY,
        ...TITLE,
        ...STYLE,
        close("head"),
        BODY,
        close("body"),
        close("html"),
      ]),
    ).toEqual([]);
  });

  it("accepts the viewport before the charset, since either may come first", () => {
    expect(
      problemsFor([HTML, HEAD, VIEWPORT, CHARSET, POLICY, close("head")]),
    ).toEqual([]);
  });

  it("accepts the policy as the only element in head", () => {
    expect(problemsFor([HTML, HEAD, POLICY, close("head")])).toEqual([]);
  });
});

describe("the policy meta is refused without a head element", () => {
  it("refuses a page with no head, and says to add the head and this exact tag", () => {
    const problems = problemsFor([HTML, BODY, POLICY, close("body")]);
    expect(problems).toEqual([
      expect.stringContaining("the page has no head element"),
    ]);
    expect(problems).toEqual([expect.stringContaining("add a head")]);
    expect(problems).toEqual([expect.stringContaining(PAGE_CSP_TAG)]);
  });
});

describe("the policy meta is refused when its count is not one", () => {
  it("refuses a head with no policy meta, and says to add this exact tag to it", () => {
    const problems = problemsFor([HTML, HEAD, ...TITLE, close("head")]);
    expect(problems).toEqual([
      expect.stringContaining("add this exact tag to its head"),
    ]);
    expect(problems).toEqual([expect.stringContaining(PAGE_CSP_TAG)]);
  });

  it("refuses two policy metas, says to keep exactly one, and states the accepted order", () => {
    const problems = problemsFor([HTML, HEAD, POLICY, POLICY, close("head")]);
    expect(problems).toEqual([
      expect.stringContaining("2 Content-Security-Policy metas"),
    ]);
    expect(problems).toEqual([expect.stringContaining("keep exactly one")]);
    for (const word of ORDER_WORDS) {
      expect(problems[0]).toContain(word);
    }
  });
});

describe("the policy meta is refused outside head, where browsers ignore it", () => {
  it("refuses a policy meta in body, after head has closed", () => {
    expect(
      problemsFor([HTML, HEAD, close("head"), BODY, POLICY, close("body")]),
    ).toEqual([expect.stringContaining("outside head")]);
  });

  it("refuses a policy meta placed after body content", () => {
    expect(
      problemsFor([
        HTML,
        HEAD,
        ...TITLE,
        close("head"),
        BODY,
        open("main"),
        close("main"),
        POLICY,
        close("body"),
      ]),
    ).toEqual([expect.stringContaining("outside head")]);
  });

  it("refuses a policy meta inside an svg in body", () => {
    expect(
      problemsFor([
        HTML,
        HEAD,
        close("head"),
        BODY,
        open("svg"),
        POLICY,
        close("svg"),
        close("body"),
      ]),
    ).toEqual([expect.stringContaining("outside head")]);
  });
});

describe("the policy meta is refused inside another element in head", () => {
  it.each(["noscript", "template", "svg"])(
    "refuses a policy meta inside <%s> in head",
    (name) => {
      expect(
        problemsFor([
          HTML,
          HEAD,
          open(name),
          POLICY,
          close(name),
          close("head"),
        ]),
      ).toEqual([expect.stringContaining(`inside <${name}>`)]);
    },
  );
});

describe("the policy meta is refused after an element in head that is not charset or viewport", () => {
  it("refuses a policy meta after a script", () => {
    expect(
      problemsFor([
        HTML,
        HEAD,
        open("script"),
        close("script"),
        POLICY,
        close("head"),
      ]),
    ).toEqual([expect.stringContaining("after <script>")]);
  });

  it("refuses a policy meta after a style", () => {
    expect(problemsFor([HTML, HEAD, ...STYLE, POLICY, close("head")])).toEqual([
      expect.stringContaining("after <style>"),
    ]);
  });

  it("refuses a policy meta after a link, which has no closing tag", () => {
    expect(
      problemsFor([
        HTML,
        HEAD,
        open("link", [{ key: "rel", value: "x" }], true),
        POLICY,
        close("head"),
      ]),
    ).toEqual([expect.stringContaining("after <link>")]);
  });

  it("refuses a policy meta after the title, since the title is not an exception", () => {
    expect(problemsFor([HTML, HEAD, ...TITLE, POLICY, close("head")])).toEqual([
      expect.stringContaining("after <title>"),
    ]);
  });

  it("refuses a policy meta after a noscript that closed before it", () => {
    expect(
      problemsFor([
        HTML,
        HEAD,
        open("noscript"),
        close("noscript"),
        POLICY,
        close("head"),
      ]),
    ).toEqual([expect.stringContaining("after <noscript>")]);
  });
});

describe("the head itself must sit directly under html", () => {
  it("refuses a head inside body, since browsers ignore it there", () => {
    expect(
      problemsFor([
        HTML,
        BODY,
        HEAD,
        POLICY,
        close("head"),
        close("body"),
        close("html"),
      ]),
    ).toEqual([expect.stringContaining("the head sits inside <body>")]);
  });
});

describe("text ends the head in a browser, so the policy meta must come before any text in head", () => {
  it("refuses a policy meta after text in head", () => {
    expect(problemsFor([HTML, HEAD, TEXT, POLICY, close("head")])).toEqual([
      expect.stringContaining("comes after text in head"),
    ]);
  });

  it("refuses text before the head, since the body would start there", () => {
    expect(problemsFor([HTML, TEXT, HEAD, POLICY, close("head")])).toEqual([
      expect.stringContaining("text comes before the head"),
    ]);
  });

  it("accepts text after the policy meta in head, since the policy already applies", () => {
    expect(problemsFor([HTML, HEAD, POLICY, TEXT, close("head")])).toEqual([]);
  });
});
