import { describe, expect, it } from "vitest";
import { escapeHtml } from "./page-escape.js";

describe("escapeHtml makes a value inert in text and in attributes", () => {
  it.each([
    ["&", "&amp;"],
    ["<", "&lt;"],
    [">", "&gt;"],
    ['"', "&quot;"],
    ["'", "&#39;"],
  ])("turns %s into %s", (raw, escaped) => {
    expect(escapeHtml(raw)).toBe(escaped);
  });

  it("escapes the ampersand once, never twice", () => {
    expect(escapeHtml("a &lt; b")).toBe("a &amp;lt; b");
  });

  it("leaves plain words alone", () => {
    expect(escapeHtml("Keep the bucket, 3 days.")).toBe(
      "Keep the bucket, 3 days.",
    );
  });
});
