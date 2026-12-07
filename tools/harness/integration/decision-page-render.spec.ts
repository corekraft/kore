import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePage, renderPage } from "../src/decision/index.js";

const EXAMPLE = readFileSync(
  new URL("./fixtures/decision-page-example.json", import.meta.url),
  "utf8",
);

const PAYLOAD = `<script>alert(1)</script><img src=x onerror=alert(1)>"'&amp;`;
const ESCAPED = `&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;amp;`;
const HOSTILE_URL = `https://example.com/a?x="><script>alert(1)</script>&y='z'`;

const ALLOWED_TAGS = new Set([
  "a",
  "article",
  "body",
  "code",
  "defs",
  "div",
  "h1",
  "h2",
  "h3",
  "head",
  "html",
  "li",
  "main",
  "marker",
  "meta",
  "ol",
  "p",
  "path",
  "line",
  "pre",
  "rect",
  "section",
  "span",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "strong",
  "style",
  "svg",
  "text",
  "title",
  "tspan",
  "ul",
]);

function hostile(value: unknown, key = ""): unknown {
  if (typeof value === "string") {
    if (key === "result") {
      return value;
    }
    return key === "url" ? HOSTILE_URL : `${value} ${PAYLOAD}`;
  }
  if (Array.isArray(value)) {
    return value.map((item) => hostile(item, key));
  }
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [name, hostile(item, name)]),
    );
  }
  return value;
}

const tagNames = (html: string): string[] => [
  ...new Set(
    [...html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)/g)].map((m) => m[1] ?? ""),
  ),
];

describe("the #3280 decision renders from its JSON through the real validator, layout and escape", () => {
  const html = renderPage(parsePage(EXAMPLE), "3459");

  it("starts with the doctype and the policy meta first after the charset", () => {
    expect(
      html.startsWith(
        `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">`,
      ),
    ).toBe(true);
  });

  it("draws both panels as flows, each group in a frame, with the arrow labels", () => {
    expect(html.match(/<svg /g)).toHaveLength(2);
    expect(html.match(/class="frame"/g)).toHaveLength(3);
    expect(html.match(/class="arrow"/g)).toHaveLength(2);
    expect(html).toContain("Cloudflare R2, EU");
    expect(html).toContain("encrypted copy");
  });

  it("shows the bill as a table of its columns and rows", () => {
    expect(html.match(/<table>/g)).toHaveLength(1);
    expect(html.match(/<th>/g)).toHaveLength(3);
    expect(html.match(/<td>/g)).toHaveLength(12);
    expect(html).toContain("<td>about $2.18</td>");
  });

  it("uses only the tags of the template, and no script", () => {
    expect(tagNames(html).filter((name) => !ALLOWED_TAGS.has(name))).toEqual(
      [],
    );
    expect(html).not.toMatch(/<script|<iframe|<form|<img|<link /);
  });

  it("renders the same bytes every time, so an unchanged page writes nothing", () => {
    expect(renderPage(parsePage(EXAMPLE), "3459")).toBe(html);
  });
});

const RUN_URL = "https://github.com/corekraft/kore/issues/1";

function withUnproven(): unknown {
  const content = hostile(JSON.parse(EXAMPLE)) as { research: object[] };
  content.research.push({
    ...content.research[0],
    result: "unproven",
    settledBy: { label: `A live restore run ${PAYLOAD}`, url: RUN_URL },
  });
  return content;
}

describe("a hostile address is no live run's issue", () => {
  it("is refused by the validator", () => {
    const content = hostile(withUnproven());
    expect(() => parsePage(JSON.stringify(content))).toThrow(
      /settledBy\.url: must be an issue of this repository/,
    );
  });
});

describe("hostile strings in every field come out inert", () => {
  const source = JSON.stringify(withUnproven());
  const html = renderPage(parsePage(source), "3459");

  it("accepts the hostile page as plain text, so only the renderer stands between it and the browser", () => {
    expect(() => parsePage(source)).not.toThrow();
  });

  it("adds no element and no attribute that the template does not write", () => {
    expect(tagNames(html).filter((name) => !ALLOWED_TAGS.has(name))).toEqual(
      [],
    );
    expect(html).not.toMatch(/<script|<img|<iframe|<form|<link /);
  });

  it("shows the payload only in its escaped form", () => {
    expect(html).toContain(ESCAPED);
    const prose = html
      .replace(/<svg[\s\S]*?<\/svg>/g, "")
      .replace(/href="[^"]*"/g, "");
    expect(prose.split(ESCAPED).join("")).not.toMatch(
      /alert\(1\)|onerror|<script/,
    );
  });

  it("escapes the label of the link to the live run", () => {
    expect(html).toContain(
      `<p>Settled by: <a href="${RUN_URL}" rel="noopener noreferrer">A live restore run ${ESCAPED}</a></p>`,
    );
  });

  it("escapes the bill's columns, cells and note", () => {
    const cells = [...html.matchAll(/<(?:th|td)>(.*?)<\/(?:th|td)>/g)].map(
      (m) => m[1] ?? "",
    );
    expect(cells).toHaveLength(15);
    for (const cell of cells) {
      expect(cell).toContain(ESCAPED);
    }
    expect(html).toMatch(
      /<p class="mute">[^<]*We haven&#39;t measured[^<]*&lt;script&gt;/,
    );
  });

  it("keeps every link address inside its attribute, escaped and percent-encoded", () => {
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1] ?? "");
    expect(hrefs.length).toBeGreaterThan(5);
    for (const href of hrefs) {
      expect(href).not.toMatch(/[<>']/);
    }
    expect(html).toContain(
      "https://example.com/a?x=%22%3E%3Cscript%3Ealert(1)%3C/script%3E&amp;y=%27z%27",
    );
  });

  it("emits a link address only as an href, never as text", () => {
    expect(html.replace(/href="[^"]*"/g, "")).not.toContain(
      "https://example.com/a",
    );
  });

  it("breaks no section: the headings still come in order", () => {
    expect([...html.matchAll(/<h2>(.*?)<\/h2>/g)].map((m) => m[1])).toEqual([
      "Intent",
      "Diagrams",
      "Research results",
      "What the bill would be",
      "Your options",
      "Why this recommendation",
      "How to answer",
      "What you do after a yes",
      "What you are not asked",
      "Evidence",
    ]);
  });
});
