import { describe, expect, it } from "vitest";
import { definitionPath } from "./role-source.js";

describe("definitionPath: where a role's definition is read", () => {
  it("reads every role from .claude/agents, the file hc run claude --agent reads", () => {
    expect(definitionPath("writer")).toBe(".claude/agents/writer.md");
    expect(definitionPath("griller")).toBe(".claude/agents/griller.md");
    expect(definitionPath("judge")).toBe(".claude/agents/judge.md");
  });

  it("never reads the decommissioned .claude/factory folder", () => {
    expect(definitionPath("advisor")).not.toContain(".claude/factory");
  });
});
