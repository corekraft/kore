import { describe, expect, it } from "vitest";
import { PAGE_CSP_TAG } from "./page-allow-list.js";
import { networkLoads } from "./page-network.js";

const UNLISTED_ATTRIBUTES = [
  {
    attribute: "attributionsrc",
    html: '<img src="data:image/png;base64,AB" attributionsrc="https://example.com/track">',
  },
  {
    attribute: "attributionsrc",
    html: '<a href="https://github.com/corekraft/kore/issues/3280" attributionsrc="https://example.com/track">Issue</a>',
  },
  {
    attribute: "ping",
    html: '<a href="#intent" ping="https://example.com/track">Intent</a>',
  },
  {
    attribute: "poster",
    html: '<div poster="https://example.com/p.png"></div>',
  },
  {
    attribute: "background",
    html: '<div background="https://example.com/b.png"></div>',
  },
  { attribute: "srcdoc", html: '<div srcdoc="<p>x</p>"></div>' },
  {
    attribute: "manifest",
    html: '<html manifest="https://example.com/app.json"></html>',
  },
  {
    attribute: "x-tracker",
    html: '<p x-tracker="https://example.com/t">x</p>',
  },
];

describe("a decision page refuses every attribute that is not on its allow-list", () => {
  it.each(UNLISTED_ATTRIBUTES)(
    "refuses the $attribute attribute, which is not on the allow-list",
    ({ attribute, html }) => {
      expect(networkLoads(html)).toEqual([
        expect.stringContaining(`uses ${attribute},`),
      ]);
    },
  );

  it("refuses attributionsrc on an img and on a link, which make the browser send a request", () => {
    expect(
      networkLoads(
        '<img src="data:image/png;base64,AB" attributionsrc="https://example.com/t"><a href="https://github.com/corekraft/kore/issues/3280" attributionsrc="https://example.com/t">x</a>',
      ),
    ).toEqual([
      expect.stringContaining("uses attributionsrc,"),
      expect.stringContaining("uses attributionsrc,"),
    ]);
  });

  it("refuses an href on an element other than a link, even an in-page anchor", () => {
    expect(networkLoads('<p href="#intent">x</p>')).toEqual([
      expect.stringContaining("uses href,"),
    ]);
  });

  it("refuses a src on an element other than an img", () => {
    expect(networkLoads('<p src="data:image/png;base64,AB">x</p>')).toEqual([
      expect.stringContaining("uses src,"),
    ]);
  });

  it("refuses a charset on an element other than meta", () => {
    expect(networkLoads('<p charset="utf-8">x</p>')).toEqual([
      expect.stringContaining("uses charset,"),
    ]);
  });

  it("refuses a meta name other than the viewport, and the content it sets", () => {
    expect(
      networkLoads('<meta name="description" content="A decision">'),
    ).toEqual([
      expect.stringContaining("uses name,"),
      expect.stringContaining("uses content,"),
    ]);
  });

  it("allows the charset meta and the viewport meta, which the reference page uses", () => {
    expect(
      networkLoads(
        '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
      ),
    ).toEqual([]);
  });
});

const UNLISTED_ELEMENTS = [
  "video",
  "audio",
  "canvas",
  "use",
  "image",
  "form",
  "input",
  "button",
  "textarea",
  "details",
  "x-widget",
];

describe("a decision page allows only the elements on its allow-list", () => {
  it.each(UNLISTED_ELEMENTS)(
    "refuses a <%s>, which is not an element the page allows",
    (element) => {
      expect(networkLoads(`<${element}>x</${element}>`)).toEqual([
        `<${element}> is not an element the page allows`,
      ]);
    },
  );
});

const REFERENCE_SHAPED_PAGE = [
  "<!doctype html>",
  '<html lang="en">',
  "<head>",
  '<meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  PAGE_CSP_TAG,
  "<title>#3280 · Off-host backup bucket · Owner decision</title>",
  "<style>",
  ":root{--bg:#0f1115;--ink:#e8eaf0}*{box-sizing:border-box}",
  ".tldr p{margin:6px 0}.tldr b{color:var(--ink)}",
  '.pro::marker{content:"+  "}',
  "svg text{font-family:inherit}",
  "table{width:100%}th,td{padding:8px 6px}",
  "</style>",
  "</head>",
  "<body>",
  "<main>",
  '<div class="mute">Owner decision · <a href="https://github.com/corekraft/kore/issues/3280">corekraft/kore#3280</a></div>',
  '<h1 id="top">Set up the off-host backup bucket</h1>',
  '<div class="tldr"><p><b>In one line:</b> you picked <i>one</i> option.</p></div>',
  "<h2>Intent</h2>",
  '<p>Backups <span class="chip">live</span> on one machine.</p>',
  "<ul><li>first</li></ul>",
  "<pre>option 1</pre>",
  "<code>option 1</code>",
  '<h3>1 · Option<span class="tag">recommended</span></h3>',
  '<table><tr><th>Setting</th></tr><tr><td colspan="2" rowspan="1">EU</td></tr></table>',
  '<a href="#top">Back to the top</a>',
  '<a href="https://github.com/corekraft/kore/blob/main/docs/domains/data-protection/decisions/0155-x.md">ADR 0155</a>',
  '<svg viewBox="0 0 920 300" width="100%" height="300" role="img" aria-label="Today versus after the decision">',
  '<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="#9aa3b2"/></marker></defs>',
  '<rect x="20" y="42" width="400" height="230" rx="14" opacity="0.5" fill="#1b1f27" stroke="#f2555a" stroke-dasharray="6 5"/>',
  '<line x1="194" y1="112" x2="244" y2="112" stroke="#9aa3b2" stroke-width="2" marker-end="url(#a)"/>',
  '<g fill="#e8eaf0" font-size="12"><text x="20" y="28" font-weight="700" text-anchor="middle">TODAY<tspan x="20" y="44">line</tspan></text></g>',
  "</svg>",
  "</main>",
  "</body>",
  "</html>",
].join("\n");

describe("a decision page built from the reference page's tags and attributes", () => {
  it("passes a page that uses every tag and attribute name the reference page uses", () => {
    expect(networkLoads(REFERENCE_SHAPED_PAGE)).toEqual([]);
  });

  it("refuses the same page once one attribute outside the allow-list is added", () => {
    expect(
      networkLoads(
        REFERENCE_SHAPED_PAGE.replace(
          "<h2>Intent</h2>",
          '<h2 attributionsrc="https://example.com/t">Intent</h2>',
        ),
      ),
    ).toEqual([expect.stringContaining("uses attributionsrc,")]);
  });
});
