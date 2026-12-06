import { describe, expect, it } from "vitest";
import { PAGE_CSP_TAG } from "./page-allow-list.js";
import { policyProblems } from "./page-network.js";
import { renderIndex } from "./page-index.js";

describe("the owner index lists exactly the open owner items", () => {
  it("links each item that has a published page to it", () => {
    const html = renderIndex(
      [{ number: 3280, title: "Off-host backup bucket" }],
      new Set([3280]),
    );
    expect(html).toContain(
      '<li><a href="decisions/3280.html">#3280 · Off-host backup bucket</a></li>',
    );
  });

  it("lists an open item with no page yet, without a link, so the gap is visible", () => {
    const html = renderIndex(
      [{ number: 3459, title: "Decision pages" }],
      new Set(),
    );
    expect(html).toContain("<li>#3459 · Decision pages (no page yet)</li>");
    expect(html).not.toContain("decisions/3459.html");
  });

  it("lists items in ascending issue number, whatever order they arrive in", () => {
    const html = renderIndex(
      [
        { number: 3459, title: "b" },
        { number: 1000, title: "a" },
      ],
      new Set(),
    );
    expect(html.indexOf("#1000")).toBeLessThan(html.indexOf("#3459"));
  });

  it("does not list a published page whose item is no longer open", () => {
    const html = renderIndex([], new Set([3280]));
    expect(html).not.toContain("3280");
  });

  it("escapes a title so it cannot inject markup into the index", () => {
    const html = renderIndex(
      [{ number: 5, title: '<img src="x"> & "q"' }],
      new Set(),
    );
    expect(html).toContain("&lt;img src=&quot;x&quot;&gt; &amp; &quot;q&quot;");
    expect(html).not.toContain('<img src="x">');
  });

  it("loads nothing from the network, so the index passes the page check too", () => {
    const html = renderIndex([{ number: 1, title: "t" }], new Set([1]));
    expect(html).not.toMatch(/src=|https?:\/\/|rel="stylesheet"/);
  });

  it("carries the exact Content-Security-Policy meta, as every page on owner-pages does", () => {
    const html = renderIndex([{ number: 1, title: "t" }], new Set([1]));
    expect(html).toContain(PAGE_CSP_TAG);
  });

  it("carries a policy the policy check accepts, so the index is refused without it too", () => {
    const html = renderIndex([{ number: 1, title: "t" }], new Set([1]));
    expect(policyProblems(html)).toEqual([]);
  });
});
