import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const agents = readFileSync(join(ROOT, "AGENTS.md"), "utf8");

/** The text of AGENTS.md § Changes: from its heading up to the next `## ` heading. */
const changes = agents.slice(
  agents.indexOf("## Changes"),
  agents.indexOf("## Agent skills"),
);

describe("the judge-evidence line in AGENTS.md (Changes)", () => {
  const lines = agents
    .split("\n")
    .filter((line) => line.includes("judge-evidence"));

  it("is exactly one line, and it sits in Changes", () => {
    expect(lines).toHaveLength(1);
    expect(changes).toContain(lines[0]);
  });

  it("is marked Audited, never Enforced", () => {
    expect(lines[0]).toContain("_Audited: `judge-evidence`_");
    expect(lines[0]).not.toContain("Enforced");
  });

  it("states the rule: evidence that matches its head and its profile", () => {
    expect(lines[0]).toMatch(/evidence/i);
    expect(lines[0]).toMatch(/head/);
    expect(lines[0]).toMatch(/profile/);
  });
});
