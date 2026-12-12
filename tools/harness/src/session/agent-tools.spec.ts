import { describe, expect, it, vi } from "vitest";
import { parseDefinition } from "./agent-definition.js";
import { describeUndeclared, undeclaredTools } from "./agent-tools.js";

vi.mock("./agent-definition.js");

function declaring(tools: string[] | undefined) {
  vi.mocked(parseDefinition).mockReturnValue(
    tools === undefined ? {} : { tools },
  );
}

const DEFINITION = (body: string) => `---\ntools: x\n---\n${body}`;

describe("describeUndeclared says where a tool is named and how to fix it", () => {
  it("names the file, the line and the tool, and says how to fix the mention", () => {
    expect(
      describeUndeclared(".claude/agents/judge.md", {
        tool: "Write",
        line: 14,
      }),
    ).toBe(
      ".claude/agents/judge.md:14 names Write, which its tools line does not give. Remove the mention, or add Write to the tools line if this role should have it.",
    );
  });
});

describe("undeclaredTools finds tools a body names that its tools line omits", () => {
  it("names each missing tool in the order the body mentions it", () => {
    declaring(["Bash"]);
    expect(
      undeclaredTools(
        DEFINITION("Load `Monitor` through ToolSearch, then TaskStop it."),
      ),
    ).toEqual([
      { tool: "Monitor", line: 4 },
      { tool: "ToolSearch", line: 4 },
      { tool: "TaskStop", line: 4 },
    ]);
  });

  it("gives the line each missing tool is named on, counting the frontmatter", () => {
    declaring(["Bash"]);
    expect(
      undeclaredTools(DEFINITION("First line.\n\nLoad `Monitor` here.")),
    ).toEqual([{ tool: "Monitor", line: 6 }]);
  });

  it("names nothing when every mentioned tool is declared", () => {
    declaring(["Bash", "Skill"]);
    expect(undeclaredTools(DEFINITION("Run `Bash`; load a Skill."))).toEqual(
      [],
    );
  });

  it("names a common tool that the body calls the Write tool, when its tools line omits it", () => {
    declaring(["Bash"]);
    expect(
      undeclaredTools(DEFINITION("Write the reason with the Write tool.")),
    ).toEqual([{ tool: "Write", line: 4 }]);
  });

  it("names nothing for a common tool called by name that its tools line gives", () => {
    declaring(["Read"]);
    expect(undeclaredTools(DEFINITION("Open it with the Read tool."))).toEqual(
      [],
    );
  });

  it("ignores an ordinary word that is also a tool name unless backticked or called a tool", () => {
    declaring(["Bash"]);
    expect(
      undeclaredTools(DEFINITION("Read AGENTS.md. Edit nothing.")),
    ).toEqual([]);
    expect(undeclaredTools(DEFINITION("Use `Read` first."))).toEqual([
      { tool: "Read", line: 4 },
    ]);
  });

  it("does not read the frontmatter as body", () => {
    declaring(["Bash"]);
    expect(undeclaredTools("---\ntools: Monitor\n---\nNo tools here.")).toEqual(
      [],
    );
  });

  it("names nothing for a definition without a tools line, which inherits every tool", () => {
    declaring(undefined);
    expect(undeclaredTools(DEFINITION("Use Monitor."))).toEqual([]);
  });
});
