import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const repo = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

const paragraphs = (text: string) => text.split(/\n\s*\n/);

describe("the judge definition says what it checks for a none declaration", () => {
  it("names the closed bug issue as the test for behaviour a none diff may add", () => {
    const rule = paragraphs(repo(".claude/agents/judge.md")).find(
      (p) =>
        p.includes("Safety pattern: none") && p.includes("closed bug issue"),
    );
    expect(rule).toBeDefined();
    expect(rule).toContain("does not describe");
    expect(rule).toContain("send");
  });

  it("sends back a none diff whose only failure at the merge base is an unrelated test, and one that closes its issue by accident", () => {
    const rule = paragraphs(repo(".claude/agents/judge.md")).find((p) =>
      p.includes("Safety pattern: none"),
    );
    expect(rule).toContain(
      "an unrelated or flaky test fails there, send it back with category `missing-proof`",
    );
    expect(rule).toContain(
      "does not mean to close the issue, send it back with category `pattern-mismatch`",
    );
  });
});

describe("the dated note in the none decision names who turns the flag off", () => {
  it("adds a note dated 2026-12-07 that names the judge as the one who turns judge-pattern-none off", () => {
    const decision = repo(
      "docs/decisions/0224-a-change-no-pattern-fits-declares-none-with-one-reason.md",
    );
    const note = decision.slice(decision.indexOf("## Note 2026-12-07"));
    expect(decision).toContain("## Note 2026-12-07");
    expect(note).toMatch(/The judge turns `judge-pattern-none` off/);
    expect(note).toContain("harness judge replay-none");
  });
});
