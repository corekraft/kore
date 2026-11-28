// The factory definitions are data session spawn reads while factory-roles is on (idea 0090): each
// must start as its role, at a declared tier, sending the agent only to tools it is granted.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDefinition } from "./agent-definition.js";
import { undeclaredTools } from "./agent-tools.js";
import { parseAgentEntry } from "./exec-agent.js";
import { FACTORY_ROLES, definitionPath } from "./role-source.js";

const ROOT = join(import.meta.dirname, "../../../..");
const read = (role: string) =>
  readFileSync(join(ROOT, definitionPath(role, true)), "utf8");

describe("every factory definition", () => {
  it.each(FACTORY_ROLES)(
    "%s has the description claude needs to start it",
    (role) => {
      expect(parseAgentEntry(read(role))?.description).toBeTruthy();
    },
  );

  it.each(FACTORY_ROLES)(
    "%s names its own role and declares the model and effort spawn launches it at",
    (role) => {
      const markdown = read(role);
      expect(markdown).toMatch(new RegExp(`^---\\nname: ${role}\\n`));
      expect(parseDefinition(markdown)).toMatchObject({
        model: expect.stringMatching(/^claude-(haiku|sonnet)-/),
        effort: expect.stringMatching(/^(low|medium|high)$/),
      });
    },
  );

  it.each(FACTORY_ROLES)(
    "%s sends the agent only to tools its tools line grants",
    (role) => {
      expect(undeclaredTools(read(role))).toEqual([]);
    },
  );

  it.each(FACTORY_ROLES)(
    "%s keeps its lab job and says how it works in Kore",
    (role) => {
      const markdown = read(role);
      expect(markdown).toContain("## Job");
      expect(markdown).toContain("## In Kore");
    },
  );
});

describe("the factory definitions of live roles keep the live harness commands", () => {
  it.each([
    ["advisor", "decision make"],
    ["principles-review", "review post"],
    ["writer", "pr open"],
    ["writer", "pr check"],
    ["writer", "session report"],
  ])("%s keeps `%s`", (role, command) => {
    expect(read(role)).toContain(command);
  });
});
