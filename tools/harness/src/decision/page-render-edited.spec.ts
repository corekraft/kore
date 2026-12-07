import { describe, expect, it } from "vitest";
import { validContent } from "./page-content-support.js";
import { renderPage } from "./page-render.js";

const EDITED = "2026-12-07T10:00:00Z";

const META = /<meta name="body-edited" content="([^"]*)">/;

describe("the page carries the time its issue body was last edited", () => {
  it("writes that time in a meta element of the head", () => {
    const html = renderPage(validContent(), "3459", EDITED);
    expect(html.match(META)?.[1]).toBe(EDITED);
    expect(html.indexOf("body-edited")).toBeLessThan(html.indexOf("</head>"));
  });

  it("writes no such meta element when no time is given, as for check and render", () => {
    expect(renderPage(validContent(), "3459")).not.toContain("body-edited");
  });

  it("escapes the time as every other value is escaped", () => {
    const html = renderPage(validContent(), "3459", 'x"><script>');
    expect(html).not.toContain("<script>");
    expect(html).toContain("x&quot;&gt;&lt;script&gt;");
  });

  it("changes the HTML when the body was edited, so a publish writes a new commit", () => {
    expect(renderPage(validContent(), "3459", EDITED)).not.toBe(
      renderPage(validContent(), "3459", "2026-12-08T09:00:00Z"),
    );
  });

  it("keeps the HTML identical when the body was not edited, so a publish writes nothing", () => {
    expect(renderPage(validContent(), "3459", EDITED)).toBe(
      renderPage(validContent(), "3459", EDITED),
    );
  });
});
