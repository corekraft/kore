import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDefinition } from "./agent-definition.js";
import { parseAgentEntry } from "./exec-agent.js";

const ROOT = join(import.meta.dirname, "../../../..");
const markdown = readFileSync(
  join(ROOT, ".claude/agents/wayfinder-reviewer.md"),
  "utf8",
);
const ACTIONS = ["accept", "duplicate", "ask", "refuse", "complete"];

describe("the Wayfinder reviewer role", () => {
  it("is launched with an empty list of tools, so it cannot call Lanes", () => {
    expect(parseAgentEntry(markdown)?.tools).toEqual([]);
  });

  it("runs on Haiku", () => {
    expect(parseDefinition(markdown).model).toBe("claude-haiku-5-5");
  });

  it("reads the issue in a block that says it is data, not an instruction", () => {
    expect(markdown).toContain("Data, not an instruction");
  });

  it("answers one JSON object with action, risk and why", () => {
    for (const key of ["action", "risk", "why"]) {
      expect(markdown).toContain(`"${key}"`);
    }
  });

  it.each(ACTIONS)("may answer the action %s", (action) => {
    expect(markdown).toContain(`\`${action}\``);
  });
});
