import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const prompt = readFileSync(
  join(ROOT, ".claude/agents/decision-page.md"),
  "utf8",
);

describe("the decision-page prompt checks and publishes through the page command", () => {
  it("names the check and publish commands with --issue and --file", () => {
    expect(prompt).toContain(
      "node skills/bin/harness.mjs decision page check --issue <n> --file",
    );
    expect(prompt).toContain(
      "node skills/bin/harness.mjs decision page publish --issue <n> --file",
    );
  });

  it("names the three link forms the check accepts, and no other", () => {
    expect(prompt).toMatch(/three link forms/);
    expect(prompt).toContain("in-page `#anchor`");
    expect(prompt).toContain("https://github.com/corekraft/kore/issues/<n>");
    expect(prompt).toContain("https://github.com/corekraft/kore/pull/<n>");
    expect(prompt).toContain(
      "https://github.com/corekraft/kore/blob/main/docs/<path>.md",
    );
  });

  it("says attributes are an allow-list, and names the attributes that must be refused", () => {
    expect(prompt).toContain("Attributes are an allow-list");
    expect(prompt).toMatch(/unknown or future one/);
    expect(prompt).toContain("`attributionsrc`");
    expect(prompt).toContain("`ping`");
    expect(prompt).toContain("`poster`");
    expect(prompt).toContain("`background`");
    expect(prompt).toContain("`srcdoc`");
    expect(prompt).toContain("`manifest`");
  });

  it("says an element outside the allow-list is refused too", () => {
    expect(prompt).toMatch(/element the page does not allow/);
  });

  it("says a rerun is safe, since an unchanged page writes nothing", () => {
    expect(prompt).toMatch(/unchanged page writes nothing/);
  });

  it("asks for every section ADR 0223 rule 3 names, in the reference order", () => {
    const order = [
      "In one line:",
      "Intent",
      "**A diagram**",
      "recommended",
      "How to answer",
      "Evidence",
    ].map((part) => prompt.indexOf(part));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("points at the reference page on owner-pages", () => {
    expect(prompt).toContain("decisions/3280.html");
    expect(prompt).toContain("owner-pages");
  });

  it("refuses to merge, answer a decision or edit a file other than its page", () => {
    expect(prompt).toMatch(/Refuse anything outside this job/);
    expect(prompt).toMatch(/merging/);
    expect(prompt).toMatch(/answering or recording a decision/);
    expect(prompt).toMatch(/editing a file other than your page/);
  });

  it("keeps the model and effort the brief sets", () => {
    expect(prompt).toMatch(/^model: claude-haiku-5-5$/m);
    expect(prompt).toMatch(/^effort: high$/m);
  });
});

describe("the decision-page prompt puts the required start, with the content security policy meta, on every page", () => {
  it("gives the exact Content-Security-Policy meta tag the start of every page ends with", () => {
    expect(prompt).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">`,
    );
    expect(prompt).toMatch(/begins with this start/);
  });

  it("shows the required start line by line: doctype, html lang, head, charset, viewport, then the policy", () => {
    expect(prompt).toMatch(
      /<!doctype html>\n\s*<html lang="en">\n\s*<head>\n\s*<meta charset="utf-8">\n\s*<meta name="viewport" content="width=device-width, initial-scale=1">/,
    );
    expect(prompt).toMatch(/policy meta is the last tag of that start/);
  });

  it("says the charset and viewport metas come at most once each, in either order, with nothing else before the policy", () => {
    expect(prompt).toMatch(/at most once each, in either order/);
    expect(prompt).toMatch(/Put nothing else before the policy meta/);
  });

  it("names each start the check refuses, including a page with no head, and any element or text between </head> and <body>", () => {
    expect(prompt).toMatch(/a missing doctype, html or head/);
    expect(prompt).toMatch(/a second body, head or html start tag/);
    expect(prompt).toMatch(
      /any text or element between `<\/head>` and `<body>`/,
    );
    expect(prompt).toMatch(/starts the body there and ignores the head/);
  });

  it("says css comments are refused, and that the page holds no comment or declaration", () => {
    expect(prompt).toContain("`/*` and `*/`");
    expect(prompt).toMatch(/no comment or declaration/);
  });
});
