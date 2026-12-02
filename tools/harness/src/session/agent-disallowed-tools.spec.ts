import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDefinition } from "./agent-definition.js";

const AGENTS = join(import.meta.dirname, "../../../../.claude/agents");

/** The tools a read-only role must not be able to write files with (#2676 R0). */
const WRITE_TOOLS = ["Edit", "Write", "NotebookEdit"];

const definitions = (): Map<string, string> =>
  new Map(
    readdirSync(AGENTS)
      .filter((file) => file.endsWith(".md"))
      .map((file) => [
        file.slice(0, -3),
        readFileSync(join(AGENTS, file), "utf8"),
      ]),
  );

/** Definitions whose tools line grants neither Edit nor Write: the read-only roles. */
const readOnly = [...definitions()].filter(([, markdown]) => {
  const { tools } = parseDefinition(markdown);
  return (
    tools !== undefined && !tools.includes("Edit") && !tools.includes("Write")
  );
});

describe("read-only agent definitions disallow the file-writing tools", () => {
  it("lists the definitions, so an empty folder cannot pass vacuously", () => {
    expect([...definitions().keys()]).toContain("writer");
  });

  it("finds read-only definitions, so the check cannot pass vacuously", () => {
    expect(readOnly.length).toBeGreaterThan(0);
  });

  it.each(readOnly)(
    "%s disallows Edit, Write and NotebookEdit",
    (role, markdown) => {
      expect(
        parseDefinition(markdown).disallowedTools,
        `.claude/agents/${role}.md must declare disallowedTools`,
      ).toEqual(WRITE_TOOLS);
    },
  );

  it("writer.md disallows none of them, since it writes files", () => {
    const writer = parseDefinition(definitions().get("writer") ?? "");
    expect(
      (writer.disallowedTools ?? []).filter((tool) =>
        WRITE_TOOLS.includes(tool),
      ),
    ).toEqual([]);
  });
});
