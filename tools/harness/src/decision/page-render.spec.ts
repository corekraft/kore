import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PageContent } from "./page-shape.js";
import { validContent } from "./page-content-support.js";
import { escapeHtml } from "./page-escape.js";
import { renderPage } from "./page-render.js";
import { pageHead } from "./page-shell.js";
import { renderPanel } from "./page-svg.js";

vi.mock("./page-escape.js", () => ({ escapeHtml: vi.fn() }));
vi.mock("./page-shell.js", () => ({ pageHead: vi.fn() }));
vi.mock("./page-svg.js", () => ({ renderPanel: vi.fn() }));

const ISSUE_URL = "https://github.com/corekraft/kore/issues/3459";

beforeEach(() => {
  vi.mocked(escapeHtml).mockImplementation((value) => `«${value}»`);
  vi.mocked(pageHead).mockReturnValue("<HEAD>");
  vi.mocked(renderPanel).mockImplementation((panel, id) => `<svg ${id}>`);
});

const page = (content: PageContent = validContent()) =>
  renderPage(content, "3459");

const headings = (html: string): string[] =>
  [...html.matchAll(/<h2>(.*?)<\/h2>/g)].map((match) => match[1] ?? "");

describe("the page carries its sections in the order the owner reads them", () => {
  it("runs from intent to evidence", () => {
    expect(headings(page())).toEqual([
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

  it("leaves out the bill section when the author gave none", () => {
    const { bill: _dropped, ...rest } = validContent();
    expect(headings(page(rest))).not.toContain("What the bill would be");
  });

  it("leaves out the not-asked section when the author gave none", () => {
    const { notAsked: _dropped, ...rest } = validContent();
    expect(headings(page(rest))).not.toContain("What you are not asked");
  });

  it("opens with the title, then the question, the recommendation and the cost", () => {
    const html = page();
    const at = (text: string) => html.indexOf(text);
    expect(at("<h1>«Keep the backup bucket off-host»</h1>")).toBeGreaterThan(
      -1,
    );
    expect(at("<h1>")).toBeLessThan(at("In one line:"));
    expect(at("In one line:")).toBeLessThan(at("Recommendation:"));
    expect(at("Recommendation:")).toBeLessThan(at("What it costs you:"));
    expect(at("What it costs you:")).toBeLessThan(at("<h2>Intent</h2>"));
    expect(html).toContain("«Should backups leave the host?»");
    expect(html).toContain("«Yes, send them to a second provider.»");
    expect(html).toContain("«About 4 euro a month.»");
  });

  it("starts with the shared head for the title, then one body", () => {
    const html = page();
    expect(html.startsWith("<HEAD>\n<body>")).toBe(true);
    expect(pageHead).toHaveBeenCalledWith(
      "Keep the backup bucket off-host",
      expect.stringContaining("prefers-color-scheme: dark"),
      "",
    );
    expect(html.match(/<body>/g)).toHaveLength(1);
    expect(html.endsWith("</body></html>\n")).toBe(true);
  });
});

describe("the page links its issue", () => {
  it("links the issue once at the top and once under evidence", () => {
    const html = page();
    expect(html.split(`href="«${ISSUE_URL}»"`)).toHaveLength(3);
  });
});

describe("diagrams show today and after side by side as cards", () => {
  it("draws each panel with its own id inside a card of one grid, today first", () => {
    const html = page();
    expect(renderPanel).toHaveBeenCalledWith(
      validContent().diagrams[0]?.today,
      "d1-today",
    );
    expect(renderPanel).toHaveBeenCalledWith(
      validContent().diagrams[0]?.after,
      "d1-after",
    );
    expect(html).toContain(
      '<div class="grid">\n<div class="card">\n<h3>Today</h3>\n<p class="mute">«Today»</p>\n<svg d1-today>',
    );
    expect(html.indexOf("<svg d1-today>")).toBeLessThan(
      html.indexOf("<svg d1-after>"),
    );
  });

  it("prints the fixed heading and the panel title on the line below, never both on one line", () => {
    const html = page();
    expect(html).toContain(
      '<h3>After the decision</h3>\n<p class="mute">«After»</p>',
    );
    expect(html).not.toMatch(/<h3>[^<]*·/);
  });

  it("puts the caption under the drawing, and none when the panel has none", () => {
    const html = page();
    expect(html).toContain(
      '<svg d1-today>\n<p class="mute">«Both live on one host.»</p>',
    );
    expect(html).toContain("<svg d1-after>\n</div>");
  });

  it("lets the grid stack the cards on a narrow screen", () => {
    page();
    expect(vi.mocked(pageHead).mock.calls[0]?.[1]).toContain(
      ".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))",
    );
  });
});

describe("the bill is a table that fits a phone", () => {
  it("writes the columns as headers and each row as cells, every cell through the escape function", () => {
    const html = page();
    expect(html).toContain(
      "<table>\n<thead><tr><th>«Backups a day»</th><th>«Monthly bill»</th></tr></thead>\n<tbody><tr><td>«300 MB»</td><td>«$0»</td></tr><tr><td>«5 GB»</td><td>«about $2.18»</td></tr></tbody>\n</table>",
    );
    expect(html).toContain(
      '<p class="mute">«Real sizes are not measured yet.»</p>',
    );
  });

  it("puts the bill after the research results and before the options", () => {
    const html = page();
    expect(html.indexOf("<h2>Research results</h2>")).toBeLessThan(
      html.indexOf("<h2>What the bill would be</h2>"),
    );
    expect(html.indexOf("<h2>What the bill would be</h2>")).toBeLessThan(
      html.indexOf("<h2>Your options</h2>"),
    );
  });

  it("lets long cells wrap instead of scrolling the page sideways", () => {
    page();
    const css = vi.mocked(pageHead).mock.calls[0]?.[1] ?? "";
    expect(css).toContain("table{width:100%;border-collapse:collapse}");
    expect(css).not.toContain("min-width");
  });
});

describe("research results show the answer first, then the source", () => {
  it("marks the result and links the source only as an href", () => {
    const html = page();
    expect(html).toContain('<span class="badge «pass»">«pass»</span>');
    expect(html).toContain(
      '<a href="«https://example.com/docs»" rel="noopener noreferrer">«Provider docs»</a>',
    );
    expect(html).toContain("«2026-12-01»");
    expect(html).not.toMatch(/>https:\/\/example\.com\/docs</);
  });
});

describe("an unproven finding names the live run that settles it", () => {
  const withFirst = (extra: object): PageContent => {
    const content = validContent();
    return {
      ...content,
      research: content.research.map((entry) => ({ ...entry, ...extra })),
    };
  };

  it("links the scheduling issue, escaped, after the words Settled by", () => {
    const html = page(
      withFirst({
        result: "unproven",
        settledBy: {
          label: "The restore run",
          url: "https://example.com/issues/1",
        },
      }),
    );
    expect(html).toContain(
      '<p>Settled by: <a href="«https://example.com/issues/1»" rel="noopener noreferrer">«The restore run»</a></p>',
    );
  });

  it("says nothing about it on a finding without one", () => {
    expect(page()).not.toContain("Settled by");
  });
});

describe("a result badge is coloured by its result and reads as words", () => {
  it("shows work needed with a space and keeps the hyphen only in the class", () => {
    const content = validContent();
    const first = content.research[0];
    const html = page({
      ...content,
      research:
        first === undefined ? [] : [{ ...first, result: "work-needed" }],
    });
    expect(html).toContain(
      '<span class="badge «work-needed»">«work needed»</span>',
    );
  });

  it("colours pass, work-needed and fail in both colour schemes", () => {
    page();
    const css = vi.mocked(pageHead).mock.calls[0]?.[1] ?? "";
    expect(css).toContain(
      ".badge.work-needed{border-color:var(--warn);color:var(--warn)}",
    );
    expect(css).toContain(
      ".badge.fail{border-color:var(--bad);color:var(--bad)}",
    );
    expect(css.match(/--warn:/g)).toHaveLength(2);
    expect(css.match(/--bad:/g)).toHaveLength(2);
  });
});

describe("each option states its gains, costs and undo, and the recommended one is marked", () => {
  it("marks exactly the recommended option", () => {
    const html = page();
    expect(html.match(/<article class="option recommended">/g)).toHaveLength(1);
    expect(html.match(/<article class="option">/g)).toHaveLength(1);
    expect(html.match(/class="tag">recommended</g)).toHaveLength(1);
  });

  it("lists the gains and costs and the way back", () => {
    const html = page();
    expect(html).toContain("<li>«Survives a host loss»</li>");
    expect(html).toContain("<li>«4 euro a month»</li>");
    expect(html).toContain("«Delete the bucket.»");
  });
});

describe("why this recommendation names the reasons and what each loser lacks", () => {
  it("lists reasons, then each losing option with its reason", () => {
    const html = page();
    expect(html).toContain(
      "<li>«It is the only option that survives a host loss.»</li>",
    );
    expect(html).toContain(
      "<li><strong>«Do nothing»</strong>: «It keeps the single point of failure.»</li>",
    );
  });
});

describe("how to answer gives the exact reply per option", () => {
  it("puts each reply alone in a code block under its option name", () => {
    const html = page();
    expect(html).toContain(
      "<h3>«Second provider»</h3>\n<pre><code>«option 1»</code></pre>",
    );
    expect(html).toContain(
      "<h3>«Do nothing»</h3>\n<pre><code>«option 2»</code></pre>",
    );
  });
});

describe("every author value goes through the one escape function", () => {
  it("shows each value only inside the marker the stub escape adds", () => {
    const content = validContent();
    const values: string[] = [];
    const walk = (value: unknown): void => {
      if (typeof value === "string") {
        values.push(value);
      } else if (Array.isArray(value)) {
        value.forEach(walk);
      } else if (typeof value === "object" && value !== null) {
        Object.values(value).forEach(walk);
      }
    };
    walk({ ...content, diagrams: [] });
    const html = page(content);
    const stripped = html.replace(/«[^»]*»/g, "");
    for (const value of values.filter((v) => !v.startsWith("https://"))) {
      expect(html).toContain(`«${value}»`);
      expect(stripped).not.toContain(value);
    }
  });

  it("emits a link address only normalised, only escaped, and only as an href", () => {
    const content = validContent();
    const hostile: PageContent = {
      ...content,
      evidence: [{ label: "L", url: 'https://example.com/a?b=1&c="x"' }],
    };
    const html = page(hostile);
    expect(html).toContain('href="«https://example.com/a?b=1&c=%22x%22»"');
    expect(html).not.toContain('c="x"');
  });
});

describe("the page loads and runs nothing", () => {
  it("has no script, iframe, form, image or stylesheet link", () => {
    expect(page()).not.toMatch(
      /<script|<iframe|<form|<img|<link|<object|<embed/,
    );
  });

  it("is readable on a phone and in both colour schemes", () => {
    page();
    const css = vi.mocked(pageHead).mock.calls[0]?.[1] ?? "";
    expect(css).toContain("@media (prefers-color-scheme: dark)");
    expect(css).toContain("overflow-wrap:anywhere");
    expect(css).toContain("svg{max-width:100%;height:auto");
    expect(css).toContain("pre{white-space:pre-wrap");
  });
});
