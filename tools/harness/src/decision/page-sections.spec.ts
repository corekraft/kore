import { describe, expect, it } from "vitest";
import { missingSections } from "./page-sections.js";

const page = (...parts: string[]) =>
  `<!doctype html><html><body><main>${parts.join("")}</main></body></html>`;

const QUESTION =
  "<p><b>In one line:</b> pick a region.</p><p><b>Recommendation:</b> EU.</p><p><b>What it costs you:</b> a few dollars.</p>";
const INTENT = "<h2>Intent: why you're being asked</h2><p>Because.</p>";
const DIAGRAM = '<div class="diagram"><svg viewBox="0 0 10 10"></svg></div>';
const OPTIONS =
  '<h2>Your options</h2><div class="card rec"><h3>1 · EU<span class="tag rec">recommended</span></h3></div><div class="card"><h3>2 · US</h3></div>';
const HOW =
  "<h2>How to answer</h2><p>Reply with one line:</p><pre>option 1</pre>";
const EVIDENCE = "<h2>Evidence</h2><p>#1610</p>";
const COMPLETE = page(QUESTION, INTENT, DIAGRAM, OPTIONS, HOW, EVIDENCE);

describe("a decision page holds every section ADR 0223 rule 3 names", () => {
  it("passes a page with all six sections", () => {
    expect(missingSections(COMPLETE)).toEqual([]);
  });

  it("refuses a page with no question line, naming the missing part", () => {
    expect(
      missingSections(page(INTENT, DIAGRAM, OPTIONS, HOW, EVIDENCE)),
    ).toEqual(["the one-line question with its recommendation and cost"]);
  });

  it("refuses a question line that has no recommendation", () => {
    const noRecommendation = page(
      "<p><b>In one line:</b> pick a region.</p><p>It costs a few dollars.</p>",
      INTENT,
      DIAGRAM,
      OPTIONS,
      HOW,
      EVIDENCE,
    );
    expect(missingSections(noRecommendation)).toEqual([
      "the one-line question with its recommendation and cost",
    ]);
  });

  it("refuses a page with no Intent heading", () => {
    expect(
      missingSections(page(QUESTION, DIAGRAM, OPTIONS, HOW, EVIDENCE)),
    ).toEqual(["Intent"]);
  });

  it("refuses a page with no inline svg diagram", () => {
    expect(
      missingSections(page(QUESTION, INTENT, OPTIONS, HOW, EVIDENCE)),
    ).toEqual(["an inline svg diagram"]);
  });

  it("refuses a page with no options heading", () => {
    expect(
      missingSections(page(QUESTION, INTENT, DIAGRAM, HOW, EVIDENCE)),
    ).toEqual(["Your options"]);
  });

  it("refuses options where none is marked recommended", () => {
    const unmarked =
      '<h2>Your options</h2><div class="card"><h3>1 · EU</h3></div><div class="card"><h3>2 · US</h3></div>';
    expect(
      missingSections(page(QUESTION, INTENT, DIAGRAM, unmarked, HOW, EVIDENCE)),
    ).toEqual(["one option marked recommended"]);
  });

  it("does not count a Recommended column heading outside the options as the marker", () => {
    const tableOnly =
      '<table><tr><th>Recommended</th></tr></table><h2>Your options</h2><div class="card"><h3>1 · EU</h3></div>';
    expect(
      missingSections(
        page(QUESTION, INTENT, DIAGRAM, tableOnly, HOW, EVIDENCE),
      ),
    ).toEqual(["one option marked recommended"]);
  });
});

describe("a decision page closes with its reply and its evidence", () => {
  it("refuses a How to answer section with no exact reply in it", () => {
    expect(
      missingSections(
        page(
          QUESTION,
          INTENT,
          DIAGRAM,
          OPTIONS,
          "<h2>How to answer</h2><p>Reply with the option you want.</p>",
          EVIDENCE,
        ),
      ),
    ).toEqual(["How to answer with the exact reply in a code or pre block"]);
  });

  it("refuses a page with no How to answer heading", () => {
    expect(
      missingSections(page(QUESTION, INTENT, DIAGRAM, OPTIONS, EVIDENCE)),
    ).toEqual(["How to answer with the exact reply in a code or pre block"]);
  });

  it("refuses a page with no Evidence heading", () => {
    expect(
      missingSections(page(QUESTION, INTENT, DIAGRAM, OPTIONS, HOW)),
    ).toEqual(["Evidence"]);
  });

  it("names every missing section together, in the order the rule gives them", () => {
    expect(missingSections(page("<p>empty</p>"))).toEqual([
      "the one-line question with its recommendation and cost",
      "Intent",
      "an inline svg diagram",
      "Your options",
      "How to answer with the exact reply in a code or pre block",
      "Evidence",
    ]);
  });

  it("reads the heading text, not the markup, so a tag inside a heading still counts", () => {
    const tagged = "<h2><span>Intent</span>: why</h2><p>x</p>";
    expect(
      missingSections(page(QUESTION, tagged, DIAGRAM, OPTIONS, HOW, EVIDENCE)),
    ).toEqual([]);
  });
});
