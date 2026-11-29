import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { changeOf, isDocPath, structuralIn } from "./profile.js";
import { FakeRunner } from "./write-support.js";

// The judge barrel loads every judge module; the unit takes only its error class (#2381).
vi.mock("../judge/index.js", () => ({
  JudgeError: class JudgeFault extends Error {},
  parseDeclaration: vi.fn(),
}));

const INPUT = { pr: 12, repo: "corekraft/kore", root: "/repo" };
const PLAN = "infra/plans/18-product-lanes.md";
const ADR = "docs/decisions/0195-evidence.md";
const NONE = { docsOnly: false, structural: false };

const diffOf = (path: string, lines: string[]): string =>
  [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    "@@ -1,3 +1,3 @@",
    ...lines,
  ].join("\n");

const diffRunner = (stdout: string, code = 0): FakeRunner =>
  new FakeRunner([
    {
      match: (command, args) =>
        command === "gh" && args[0] === "pr" && args[1] === "diff",
      result: { stdout, code, stderr: code === 0 ? "" : "HTTP 502" },
    },
  ]);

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

describe("changeOf reads a docs-only change, and fetches the diff only for one", () => {
  it("reads no change from a pull request with no changed path", async () => {
    const runner = diffRunner("");
    expect(await changeOf(runner, INPUT, [])).toEqual(NONE);
    expect(runner.calls).toHaveLength(0);
  });

  it("reads no docs-only change, and fetches no diff, when one changed path is code", async () => {
    const runner = diffRunner("");
    expect(
      await changeOf(runner, INPUT, [
        "docs/index.md",
        "tools/harness/src/evidence/profile.ts",
      ]),
    ).toEqual(NONE);
    expect(runner.calls).toHaveLength(0);
  });

  it("reads a docs-only change with no structure from the diff when every path is documentation", async () => {
    const runner = diffRunner(diffOf("README.md", ["+Some prose."]));
    expect(await changeOf(runner, INPUT, ["README.md", ADR])).toEqual({
      docsOnly: true,
      structural: false,
    });
    expect(runner.calls[0]).toMatchObject({
      command: "gh",
      args: ["pr", "diff", "12", "--repo", "corekraft/kore"],
      options: { cwd: "/repo" },
    });
  });

  it("reads a docs-only change that alters a plan's structure as structural", async () => {
    const runner = diffRunner(diffOf(PLAN, ["+### Step 8: A new step"]));
    expect(await changeOf(runner, INPUT, [PLAN])).toEqual({
      docsOnly: true,
      structural: true,
    });
  });

  it("refuses, naming the PR, when gh cannot read its diff", async () => {
    const runner = diffRunner("", 1);
    await expect(changeOf(runner, INPUT, ["README.md"])).rejects.toThrow(
      JudgeError,
    );
    await expect(changeOf(runner, INPUT, ["README.md"])).rejects.toThrow(
      /gh pr diff failed for PR #12/,
    );
  });
});
