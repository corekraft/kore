import { describe, expect, it } from "vitest";
import { networkLoads } from "./page-network.js";

const ADDRESS = "//evil.example/x.png";

const HIDDEN_URLS = [
  { form: "a decimal entity", css: `u&#114;l(${ADDRESS})` },
  { form: "a hex entity", css: `u&#x72;l(${ADDRESS})` },
  { form: "a css escape", css: `u\\72 l(${ADDRESS})` },
];

describe("a decision page refuses a css url split by a nested style element", () => {
  it.each(HIDDEN_URLS)(
    "refuses $form, which the outer style keeps after the first </style>",
    ({ css }) => {
      const html = `<svg><style><style></style>a{background:${css}}</style></svg>`;
      expect(networkLoads(html).length).toBeGreaterThan(0);
    },
  );

  it("refuses the exact bypass that a challenger found", () => {
    expect(
      networkLoads(
        "<svg><style><style></style>a{background:u&#114;l(//evil.example/x.png)}</style></svg>",
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe("a decision page refuses an entity or a css escape in a style element", () => {
  it.each(HIDDEN_URLS)("refuses $form in a style block", ({ css }) => {
    expect(
      networkLoads(`<style>a{background:${css}}</style>`).length,
    ).toBeGreaterThan(0);
  });

  it.each(HIDDEN_URLS)("refuses $form in a style attribute", ({ css }) => {
    expect(
      networkLoads(`<p style="background:${css}">x</p>`).length,
    ).toBeGreaterThan(0);
  });
});

describe("a decision page refuses a tag inside a style element", () => {
  it("refuses a nested style element", () => {
    expect(
      networkLoads("<svg><style><style>a{fill:red}</style></style></svg>")
        .length,
    ).toBeGreaterThan(0);
  });

  it("refuses an svg element nested inside a style element", () => {
    expect(
      networkLoads("<svg><style><g></g>a{fill:red}</style></svg>").length,
    ).toBeGreaterThan(0);
  });

  it("refuses an img tag that a style element holds", () => {
    expect(
      networkLoads(
        '<style>a{fill:red}<img src="https://example.com/a.png"></style>',
      ),
    ).not.toEqual([]);
  });
});

describe("a decision page refuses attr(), which reads an attribute as a url", () => {
  it("refuses attr() in a style block", () => {
    expect(
      networkLoads("<style>a{background:attr(data-x url)}</style>"),
    ).toContainEqual(expect.stringContaining("attr("));
  });

  it("refuses attr() in a style attribute", () => {
    expect(
      networkLoads('<p style="background:attr(data-x url)">x</p>'),
    ).toContainEqual(expect.stringContaining("attr("));
  });
});

const REFUSED_FUNCTIONS = [
  "attr",
  "image-set",
  "-webkit-image-set",
  "image",
  "src",
  "cross-fade",
  "element",
  "paint",
];

describe("a decision page refuses every css function that is not on its allow-list", () => {
  it.each(REFUSED_FUNCTIONS)("refuses %s() in a style block", (name) => {
    expect(
      networkLoads(`<style>a{background:${name}(x)}</style>`),
    ).toContainEqual(expect.stringContaining(`${name}(`));
  });

  it.each(REFUSED_FUNCTIONS)("refuses %s() in a style attribute", (name) => {
    expect(
      networkLoads(`<p style="background:${name}(x)">x</p>`),
    ).toContainEqual(expect.stringContaining(`${name}(`));
  });
});

const ALLOWED_FUNCTIONS = [
  "rgb(1 2 3)",
  "rgba(1,2,3,0.5)",
  "hsl(210 20% 80%)",
  "hsla(210,20%,80%,0.5)",
  "calc(1rem + 2px)",
  "var(--ink)",
  "min(10rem,50%)",
  "max(1px,2px)",
  "clamp(1rem,2vw,3rem)",
  "linear-gradient(135deg,#1a2233,#171a21)",
  "radial-gradient(circle,#fff,#000)",
  "repeat(auto-fit,minmax(280px,1fr))",
];

describe("a decision page allows the css functions on its allow-list", () => {
  it.each(ALLOWED_FUNCTIONS)("allows %s in a style block", (call) => {
    expect(networkLoads(`<style>a{color:${call}}</style>`)).toEqual([]);
  });
});

const REFUSED_URLS = [
  "https://evil.example/x.png",
  "theme.css",
  "//evil.example/x.png",
  "data:image/png;base64,AB",
];

describe("a decision page allows a css url only with an in-page #id", () => {
  it.each(REFUSED_URLS)("refuses url(%s) in a style block", (address) => {
    expect(
      networkLoads(`<style>a{background:url(${address})}</style>`),
    ).toContainEqual(expect.stringContaining("url("));
  });

  it("refuses an upper-case URL( that names a remote file", () => {
    expect(
      networkLoads(`<style>a{background:URL(${ADDRESS})}</style>`),
    ).not.toEqual([]);
  });

  it("allows a quoted in-page #id", () => {
    expect(networkLoads(`<style>a{fill:url("#gradient")}</style>`)).toEqual([]);
  });
});

const AT_RULES = [
  ["@import", "@import url(theme.css);"],
  ["@font-face", "@font-face{font-family:x;src:local(x)}"],
  ["@namespace", "@namespace svg url(#a);"],
];

describe("a decision page refuses every @ rule in a style element", () => {
  it.each(AT_RULES)("refuses %s", (name, rule) => {
    expect(networkLoads(`<style>${rule}</style>`)).toContainEqual(
      expect.stringContaining(name),
    );
  });
});

const COMMENT = "css comment";

describe("a decision page refuses every css comment, whatever it names", () => {
  it.each([
    ["a comment that names url", "a{color:red/* url */}"],
    ["a comment that holds an @", "/* @import */a{color:red}"],
    ["a plain comment", "/* plain */a{color:red}"],
    ["a comment with no space", "a{color:red/*x*/}"],
  ])("refuses %s in a style block", (_name, css) => {
    expect(networkLoads(`<style>${css}</style>`)).toContainEqual(
      expect.stringContaining(COMMENT),
    );
  });

  it.each([
    ["a comment that names url", "color:red/* url */"],
    ["a plain comment", "/* plain */color:red"],
  ])("refuses %s in a style attribute", (_name, css) => {
    expect(networkLoads(`<p style="${css}">x</p>`)).toContainEqual(
      expect.stringContaining(COMMENT),
    );
  });

  it("refuses a url that a removed comment joins back together", () => {
    expect(
      networkLoads(`<style>a{background:ur/**/l(${ADDRESS})}</style>`),
    ).not.toEqual([]);
  });

  it("refuses a stray */ with no opening /*", () => {
    expect(networkLoads("<style>a{x:y*/}</style>")).toContainEqual(
      expect.stringContaining(COMMENT),
    );
  });
});

const BYPASS_PAGES = [
  {
    form: "a double-quoted image-set in a style block",
    html: `<style>a{content:"/*";background:image-set("//evil.example/x" 1x);x:"*/"}</style>`,
  },
  {
    form: "a single-quoted image-set in a style block",
    html: `<style>a{content:'/*';background:image-set('//evil.example/x' 1x);x:'*/'}</style>`,
  },
  {
    form: "a double-quoted -webkit-image-set in a style block",
    html: `<style>a{content:"/*";background:-webkit-image-set("//evil.example/x" 1x);x:"*/"}</style>`,
  },
  {
    form: "a single-quoted -webkit-image-set in a style block",
    html: `<style>a{content:'/*';background:-webkit-image-set('//evil.example/x' 1x);x:'*/'}</style>`,
  },
  {
    form: "a double-quoted image-set in a style attribute",
    html: `<p style='a{content:"/*";background:image-set("//evil.example/x" 1x);x:"*/"}'>x</p>`,
  },
  {
    form: "a single-quoted -webkit-image-set in a style attribute",
    html: `<p style="content:'/*';background:-webkit-image-set('//evil.example/x' 1x);x:'*/'">x</p>`,
  },
];

describe("a decision page refuses the css comment bypass a challenger found", () => {
  it.each(BYPASS_PAGES)("refuses $form", ({ html }) => {
    expect(networkLoads(html)).toContainEqual(expect.stringContaining(COMMENT));
  });

  it("refuses a /* inside a css string, which a comment stripper would leave in place", () => {
    expect(networkLoads(`<style>a{content:"/*"}</style>`)).toContainEqual(
      expect.stringContaining(COMMENT),
    );
  });

  it("refuses a */ inside a css string", () => {
    expect(networkLoads(`<style>a{content:"*/"}</style>`)).toContainEqual(
      expect.stringContaining(COMMENT),
    );
  });
});

const ORDINARY_RULES = `:root{--ink:#e8eaf0;--bg:rgb(15 17 21 / 50%)}
body{font-family:Georgia,serif;margin:0 auto;color:var(--ink);background:linear-gradient(135deg,#1a2233,#171a21)}
h1{font-size:2rem;margin:6px 0;padding:calc(1rem + 2px)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
rect{fill:url(#g);filter:url(#f)}
a{color:hsl(210 20% 80%);min-width:clamp(1rem,2vw,3rem);max-width:min(10rem,50%)}
p::marker{content:"+  "}`;

describe("a decision page keeps ordinary css rules and in-page urls", () => {
  it("passes colours, fonts, margins, var(), and in-page urls in a style block", () => {
    expect(networkLoads(`<style>${ORDINARY_RULES}</style>`)).toEqual([]);
  });

  it("passes a fill and a filter that point at an in-page #id", () => {
    expect(
      networkLoads(
        '<svg><defs><marker id="g"></marker></defs><path fill="url(#g)" d="M0,0"/><path style="filter:url(#g)" d="M0,0"/></svg>',
      ),
    ).toEqual([]);
  });

  it("passes plain colour, margin and font declarations in a style attribute", () => {
    expect(
      networkLoads(
        '<p style="color:#9aa3b2;margin:0 auto;font-size:12px">x</p>',
      ),
    ).toEqual([]);
  });
});
