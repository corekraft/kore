import { describe, expect, it } from "vitest";
import { checkPage } from "./page-check.js";

const COMPLETE = `<!doctype html><html><body><main>
<div class="mute">Owner decision · <a href="https://github.com/corekraft/kore/issues/3459">corekraft/kore#3459</a></div>
<div class="tldr"><p><b>In one line:</b> pick a region.</p><p><b>Recommendation:</b> EU.</p><p><b>What it costs you:</b> a few dollars.</p></div>
<h2>Intent: why you're being asked</h2><p>Because.</p>
<div class="diagram"><svg viewBox="0 0 10 10"></svg></div>
<h2>Your options</h2><div class="card rec"><h3>1 · EU<span class="tag rec">recommended</span></h3></div><div class="card"><h3>2 · US</h3></div>
<h2>How to answer</h2><pre>option 1</pre>
<h2>Evidence</h2><p>#1610</p>
</main></body></html>`;

describe("checkPage passes a page that loads nothing and holds every section", () => {
  it("returns no problems for a complete page that links its issue", () => {
    expect(checkPage(COMPLETE, "3459")).toEqual([]);
  });

  it("refuses a page that does not link its own issue, since ADR 0223 rule 4 says the page links its issue", () => {
    expect(checkPage(COMPLETE, "3280")).toEqual([
      "the page does not link its issue #3280 (no link to .../issues/3280)",
    ]);
  });

  it("does not take issue 3459 as a link to issue 34590", () => {
    expect(checkPage(COMPLETE, "345")).toEqual([
      "the page does not link its issue #345 (no link to .../issues/345)",
    ]);
  });

  it("reports a network load and a missing section together, so one run names every fix", () => {
    const broken = COMPLETE.replace(
      "<svg viewBox",
      '<img src="https://example.com/a.png"><svg viewBox',
    ).replace("<h2>Evidence</h2>", "");
    expect(checkPage(broken, "3459")).toEqual([
      '<img src="https://example.com/a.png"> loads from the network',
      "Evidence",
    ]);
  });
});
