import { describe, expect, it } from "vitest";
import { IdeaError } from "./error.js";
import { withIssue } from "./issue-line.js";

const FRONTMATTER = [
  "---",
  "summary: Cache the probe results",
  "date: 2026-03-04",
  "---",
  "",
  "# Idea 0001: Cache the probe results",
  "",
].join("\n");

describe("withIssue", () => {
  it("inserts an issue line before the closing fence when none exists", () => {
    expect(withIssue(FRONTMATTER, "185")).toBe(
      FRONTMATTER.replace(
        "date: 2026-03-04\n",
        "date: 2026-03-04\nissue: 185\n",
      ),
    );
  });

  it("replaces an existing issue line and touches nothing else", () => {
    const linked = withIssue(FRONTMATTER, "185");
    expect(withIssue(linked, "300")).toBe(
      linked.replace("issue: 185", "issue: 300"),
    );
  });

  it("refuses a file with no frontmatter to record the issue in", () => {
    expect(() => withIssue("# Idea 0001: x\n", "185")).toThrow(
      new IdeaError("The idea has no frontmatter to record the issue in."),
    );
  });
});
