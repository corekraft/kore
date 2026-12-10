import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDefinition } from "./agent-definition.js";
import { undeclaredTools } from "./agent-tools.js";
import { parseAgentEntry } from "./exec-agent.js";

const ROOT = join(import.meta.dirname, "../../../..");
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

describe("the ticket reviewer's safety pattern check", () => {
  const markdown = read("ticket-review");

  it("requires one Safety pattern line on each ticket", () => {
    expect(markdown).toContain("Safety pattern: <pattern>");
  });

  it("returns a ticket with no Safety pattern line, naming the pattern that fits", () => {
    expect(markdown).toMatch(
      /Safety pattern[^\n]*missing[^\n]*return[^\n]*pattern that fits/i,
    );
  });

  it("returns a ticket whose named pattern cannot fit the described change", () => {
    expect(markdown).toMatch(
      /pattern[^\n]*cannot fit[^\n]*return[^\n]*feature-flagged/i,
    );
  });
});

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
