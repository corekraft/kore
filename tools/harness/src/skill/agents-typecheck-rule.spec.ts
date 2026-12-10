import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const agents = readFileSync(join(ROOT, "AGENTS.md"), "utf8");

const start = agents.indexOf("- **Typecheck, lint, format");
const rule = agents.slice(start, agents.indexOf("\n- ", start + 1));

describe("the typecheck, lint and format rule in AGENTS.md", () => {
  it("is a bullet of Changes", () => {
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

  it("says that no CI job checks format", () => {
    expect(rule).toContain("No CI job checks format.");
  });

  it("links the decision that splits the checks between the commit hook and CI check", () => {
    expect(rule).toContain(
      "(docs/decisions/0253-the-commit-hook-typechecks-lints-and-formats-and-ci-check-runs-the-related-tests-and-type-aware-lint.md)",
    );
  });
});
