import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const agents = readFileSync(join(ROOT, "AGENTS.md"), "utf8");
const RULE_PATH = "docs/principles/changes/checks-before-commit.md";
const rule = readFileSync(join(ROOT, RULE_PATH), "utf8").replace(/\s+/g, " ");

const start = agents.indexOf("- **[Typecheck, lint, format");

describe("the typecheck, lint and format rule", () => {
  it("is a bullet of Changes in AGENTS.md that links its full text", () => {
    expect(agents.slice(start, agents.indexOf("\n", start))).toContain(
      `(${RULE_PATH})`,
    );
    expect(start).toBeGreaterThan(agents.indexOf("## Changes"));
    expect(start).toBeLessThan(agents.indexOf("## Agent skills"));
  });

  it("names the flags that move its checks to CI check", () => {
    expect(rule).toContain("`related-tests-in-ci`");
    expect(rule).toContain("`type-aware-lint-in-ci`");
  });

  it("names the flags that move the checks of pr open and pr evidence to the evidence workflow", () => {
    expect(rule).toContain("`evidence-in-ci`");
    expect(rule).toContain("`evidence-on-actions`");
  });

  it("says that CI check reads only the files a change adds, copies, modifies or renames", () => {
    expect(rule).toContain(
      "only the files a change adds, copies, modifies or renames",
    );
  });

  it("says that a change which only deletes files runs no typecheck, lint or test in CI check", () => {
    expect(rule).toContain(
      "a change that only deletes files runs no typecheck, lint or test",
    );
  });

  it("says that no CI job checks format", () => {
    expect(rule).toContain("No CI job checks format.");
  });

  it("links the decision that splits the checks between the commit hook and CI check", () => {
    expect(rule).toContain(
      "(../../decisions/0253-the-commit-hook-typechecks-lints-and-formats-and-ci-check-runs-the-related-tests-and-type-aware-lint.md)",
    );
  });
});
