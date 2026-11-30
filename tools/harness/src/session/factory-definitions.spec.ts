// The lab-graduated factory roles live in .claude/agents since the owner's decision of 2026-11-30, where
// session spawn and hc run claude --agent read them: each must start as its role, at a declared tier,
// sending the agent only to tools it is granted, and keep its lab job beside how it works in Kore.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDefinition } from "./agent-definition.js";
import { undeclaredTools } from "./agent-tools.js";
import { parseAgentEntry } from "./exec-agent.js";

const ROOT = join(import.meta.dirname, "../../../..");
/** The factory roles with no older live definition: their lab definitions are the live ones. */
const LAB_ROLES = [
  "answerer",
  "evidence-freshness",
  "goal-check",
  "griller",
  "release-gate",
  "ticket-review",
];
const read = (role: string) =>
  readFileSync(join(ROOT, `.claude/agents/${role}.md`), "utf8");

describe("every lab-graduated definition", () => {
  it.each(LAB_ROLES)(
    "%s has the description claude needs to start it",
    (role) => {
      expect(parseAgentEntry(read(role))?.description).toBeTruthy();
    },
  );

  it.each(LAB_ROLES)(
    "%s names its own role and declares the model and effort it starts at",
    (role) => {
      const markdown = read(role);
      expect(markdown).toMatch(new RegExp(`^---\\nname: ${role}\\n`));
      expect(parseDefinition(markdown)).toMatchObject({
        model: expect.stringMatching(/^claude-(haiku|sonnet)-/),
        effort: expect.stringMatching(/^(low|medium|high)$/),
      });
    },
  );

  it.each(LAB_ROLES)(
    "%s sends the agent only to tools its tools line grants",
    (role) => {
      expect(undeclaredTools(read(role))).toEqual([]);
    },
  );

  it.each(LAB_ROLES)(
    "%s keeps its lab job and says how it works in Kore",
    (role) => {
      const markdown = read(role);
      expect(markdown).toContain("## Job");
      expect(markdown).toContain("## In Kore");
    },
  );
});
