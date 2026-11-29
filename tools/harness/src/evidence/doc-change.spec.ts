// isDocPath and structuralIn read a pull request's documentation change (ADR 0195, #2405). Both are
// pure: they need no collaborator, so the unit runs with none mocked.
import { describe, expect, it } from "vitest";
import { isDocPath, structuralIn } from "./doc-change.js";

const PLAN = "infra/plans/18-product-lanes.md";
const ADR = "docs/decisions/0195-evidence.md";

const diffOf = (path: string, lines: string[]): string =>
  [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    "@@ -1,3 +1,3 @@",
    ...lines,
  ].join("\n");

describe("isDocPath counts a Markdown file as documentation, but not a prompt the harness runs", () => {
  it.each([
    "docs/index.md",
    PLAN,
    ADR,
    "README.md",
    "AGENTS.md",
    "CHANGELOG.md",
  ])("counts %s as documentation", (path) => {
    expect(isDocPath(path)).toBe(true);
  });

  it.each([
    "tools/harness/src/evidence/profile.ts",
    "skills/retro/SKILL.md",
    ".claude/agents/writer.md",
    "docs/diagram.mmd",
    "docs/logo.png",
  ])("does not count %s as documentation", (path) => {
    expect(isDocPath(path)).toBe(false);
  });
});

describe("structuralIn reads a docs change to a plan's or ADR's structure, or to a flow", () => {
  it("finds no structure in a step ticked off, whose text is unchanged", () => {
    const diff = diffOf(PLAN, [
      "- - [ ] Ship the thing",
      "+- [x] Ship the thing",
    ]);
    expect(structuralIn(diff)).toBe(false);
  });

  it("finds structure in a step or heading the change adds", () => {
    const diff = diffOf(PLAN, ["+### Step 8: A new step"]);
    expect(structuralIn(diff)).toBe(true);
  });

  it("finds structure in a heading the change removes", () => {
    const diff = diffOf(ADR, ["-## Consequences"]);
    expect(structuralIn(diff)).toBe(true);
  });

  it("finds no structure in a heading moved to another place, its text unchanged", () => {
    const diff = diffOf(ADR, ["-## Status", "+## Status"]);
    expect(structuralIn(diff)).toBe(false);
  });

  it("finds a flow in a changed Mermaid or arrow line, in any document", () => {
    expect(structuralIn(diffOf("docs/index.md", ["+  A --> B"]))).toBe(true);
    expect(structuralIn(diffOf("README.md", ["-```mermaid"]))).toBe(true);
  });

  it("finds no structure in prose, or in a heading outside a plan or ADR", () => {
    expect(structuralIn(diffOf(PLAN, ["+Some more prose."]))).toBe(false);
    expect(structuralIn(diffOf("docs/index.md", ["+## A heading"]))).toBe(
      false,
    );
  });

  it("finds no structure in an empty diff", () => {
    expect(structuralIn("")).toBe(false);
  });
});
