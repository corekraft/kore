import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { undeclaredTools } from "./agent-tools.js";

const AGENTS = join(import.meta.dirname, "../../../../.claude/agents");

describe("every agent definition", () => {
  it.each(readdirSync(AGENTS).filter((file) => file.endsWith(".md")))(
    "%s sends the agent only to tools its tools line grants",
    (file) => {
      const markdown = readFileSync(join(AGENTS, file), "utf8");
      expect(
        undeclaredTools(markdown).map(
          ({ tool, line }) =>
            `.claude/agents/${file}:${line} names ${tool}, which its tools line does not give`,
        ),
      ).toEqual([]);
    },
  );
});
