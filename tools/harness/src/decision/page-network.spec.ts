import { describe, expect, it } from "vitest";
import { networkLoads } from "./page-network.js";

describe("a decision page loads nothing from the network", () => {
  it("refuses an image whose src is an https address", () => {
    expect(networkLoads('<img src="https://example.com/a.png">')).toHaveLength(
      1,
    );
  });

  it("refuses a protocol-relative src", () => {
    expect(networkLoads('<img src="//example.com/a.png">')).toHaveLength(1);
  });

  it("refuses any script that names a src", () => {
    expect(networkLoads('<script src="app.js"></script>')).toHaveLength(1);
  });

  it("refuses a stylesheet link", () => {
    expect(
      networkLoads('<link rel="stylesheet" href="styles.css">'),
    ).toHaveLength(1);
  });

  it("refuses an @import in a style block", () => {
    expect(
      networkLoads("<style>@import url(theme.css);</style>"),
    ).toContainEqual(expect.stringContaining("@import"));
  });

  it("refuses an href to a web address outside an anchor, such as an svg use", () => {
    expect(
      networkLoads('<svg><use href="https://example.com/s.svg#a"></use></svg>'),
    ).toHaveLength(1);
  });

  it("refuses a css url() that points at the network", () => {
    expect(
      networkLoads(
        '<div style="background:url(https://example.com/x.png)"></div>',
      ),
    ).toHaveLength(1);
  });

  it("names the element and the address it loads, so the author can fix it", () => {
    const [problem] = networkLoads('<img src="https://example.com/a.png">');
    expect(problem).toContain("<img");
    expect(problem).toContain("https://example.com/a.png");
  });

  it("allows inline svg, fragment references and data uris", () => {
    expect(
      networkLoads(
        '<svg><defs><marker id="a"></marker></defs><path marker-end="url(#a)"/></svg><img src="data:image/png;base64,AB//CD==">',
      ),
    ).toEqual([]);
  });
});

describe("a decision page runs no script and embeds nothing", () => {
  it("refuses an inline script that has no src, since every script is refused", () => {
    expect(networkLoads("<script>alert(1)</script>")).toHaveLength(1);
  });

  it("refuses a script whatever its case or type", () => {
    expect(
      networkLoads('<SCRIPT type="module">import "./a.js"</SCRIPT>'),
    ).toHaveLength(1);
  });

  it("refuses a meta refresh that sends the reader to another address", () => {
    expect(
      networkLoads(
        '<meta http-equiv="refresh" content="0; url=https://example.com/">',
      ),
    ).toHaveLength(1);
  });

  it("refuses an iframe, with a src or with inline srcdoc", () => {
    expect(
      networkLoads('<iframe src="https://example.com/"></iframe>'),
    ).toHaveLength(1);
    expect(networkLoads('<iframe srcdoc="<p>x</p>"></iframe>')).toHaveLength(1);
  });

  it("refuses an object and an embed, which load a plugin", () => {
    expect(
      networkLoads('<object data="https://example.com/x.svg"></object>'),
    ).toHaveLength(1);
    expect(
      networkLoads('<embed src="https://example.com/x.pdf">'),
    ).toHaveLength(1);
  });

  it("refuses a form action, and a formaction on a button", () => {
    expect(
      networkLoads(
        '<form action="https://example.com/collect"><input name="a"></form>',
      ),
    ).toHaveLength(1);
    expect(
      networkLoads('<button formaction="https://example.com/x">Send</button>'),
    ).toHaveLength(1);
  });

  it("refuses an event handler attribute, since it runs code", () => {
    expect(
      networkLoads('<img src="data:image/png;base64,AB" onerror="alert(1)">'),
    ).toHaveLength(1);
  });

  it("refuses an svg animation, which can set an address the page loads", () => {
    expect(
      networkLoads(
        '<svg><image><animate attributeName="href" to="https://example.com/a.png"/></image></svg>',
      ),
    ).toHaveLength(1);
  });
});

describe("a decision page hides no address from the check", () => {
  it("refuses an address hidden by an html entity, such as h&#116;tps", () => {
    expect(
      networkLoads('<img src="h&#116;tps://example.com/a.png">'),
    ).toHaveLength(1);
    expect(
      networkLoads('<a href="h&#116;tps://example.com/">x</a>'),
    ).toHaveLength(1);
  });

  it("refuses a css backslash escape that hides url() in a style attribute", () => {
    expect(
      networkLoads(
        '<div style="background:url(\\68ttps://example.com/x.png)"></div>',
      ),
    ).not.toEqual([]);
  });

  it("refuses a css backslash escape that hides a function name in a style block", () => {
    expect(
      networkLoads(
        "<style>a{background:\\75rl(https://example.com/x.png)}</style>",
      ),
    ).not.toEqual([]);
  });

  it("refuses an img whose quoted alt holds a > that would hide its src", () => {
    const problems = networkLoads(
      '<img alt="a>b" src="https://example.com/a.png">',
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("https://example.com/a.png");
  });

  it("refuses an unquoted attribute with a stray quote that would hide its src", () => {
    const problems = networkLoads(
      '<img alt=a"b src="https://example.com/a.png">',
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("https://example.com/a.png");
  });

  it("refuses a tag that a style block tries to hide from the scan", () => {
    expect(
      networkLoads('<style>x<y "</style><img src="https://example.com/a.png">'),
    ).not.toEqual([]);
  });
});

const URL_ATTRIBUTES = [
  "fill",
  "stroke",
  "filter",
  "mask",
  "clip-path",
  "marker-start",
  "marker-mid",
  "marker-end",
  "cursor",
  "style",
  "flood-color",
  "lighting-color",
  "stop-color",
  "color-profile",
];

const HIDDEN_URLS: Record<string, string> = {
  "an html decimal entity": "&#117;rl(https://example.com/f.svg#f)",
  "an html hex entity": "&#x75;rl(https://example.com/f.svg#f)",
  "a css escape": "\\75 rl(https://example.com/f.svg#f)",
};

const HIDDEN_CASES = URL_ATTRIBUTES.flatMap((attribute) =>
  Object.entries(HIDDEN_URLS).map(([form, value]) => ({
    attribute,
    form,
    value,
  })),
);

const PLAIN_TEXT_ATTRIBUTES = [
  "id",
  "class",
  "lang",
  "title",
  "alt",
  "role",
  "aria-label",
  "data-note",
  "width",
  "height",
  "viewBox",
  "d",
  "points",
  "x",
  "y",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "transform",
  "offset",
  "opacity",
  "stroke-width",
  "colspan",
  "rowspan",
];

describe("a decision page hides no css url in an attribute that can hold one", () => {
  it.each(HIDDEN_CASES)(
    "refuses $form in the $attribute attribute, which can hold a css url",
    ({ attribute, value }) => {
      const problems = networkLoads(`<path ${attribute}="${value}"/>`);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(attribute);
    },
  );

  it("refuses an entity in a style block, which an inline svg style element decodes", () => {
    expect(
      networkLoads(
        "<svg><style>a{fill:&#117;rl(https://example.com/f.svg#f)}</style></svg>",
      ),
    ).toHaveLength(1);
  });

  it("refuses an entity in an unquoted filter value", () => {
    expect(
      networkLoads("<rect filter=&#117;rl(https://example.com/f.svg#f)>"),
    ).toHaveLength(1);
  });

  it("refuses the plain url form in a filter, as before", () => {
    expect(
      networkLoads('<rect filter="url(https://example.com/f.svg#f)"/>'),
    ).toHaveLength(1);
  });

  it("allows the plain safe form, a fill colour and an in-page filter", () => {
    expect(
      networkLoads(
        '<defs><filter id="f"></filter></defs><path fill="#aabbcc" filter="url(#f)"/>',
      ),
    ).toEqual([]);
  });

  it.each(PLAIN_TEXT_ATTRIBUTES)(
    "does not refuse an ampersand in the %s attribute, which cannot hold a url",
    (attribute) => {
      expect(networkLoads(`<p ${attribute}="a &amp; b">x</p>`)).toEqual([]);
    },
  );
});

describe("a decision page links only to its own anchors and its issue", () => {
  it("allows a web link inside an anchor when it is the issue link", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/issues/3280">issue</a>',
      ),
    ).toEqual([]);
  });

  it("allows a link to an in-page anchor", () => {
    expect(networkLoads('<a href="#intent">Intent</a>')).toEqual([]);
  });

  it("refuses a link to another website, a relative page or a mail address", () => {
    expect(networkLoads('<a href="https://example.com/">x</a>')).toHaveLength(
      1,
    );
    expect(networkLoads('<a href="page.html">x</a>')).toHaveLength(1);
    expect(networkLoads('<a href="mailto:a@example.com">x</a>')).toHaveLength(
      1,
    );
  });

  it("refuses a link to a file in the repository, since only the issue link is allowed", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/blob/main/docs/x.md">x</a>',
      ),
    ).toHaveLength(1);
  });

  it("refuses an issue link with anything after its number", () => {
    expect(
      networkLoads(
        '<a href="https://github.com/corekraft/kore/issues/3280/x">x</a>',
      ),
    ).toHaveLength(1);
  });
});
