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
      "svg",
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
