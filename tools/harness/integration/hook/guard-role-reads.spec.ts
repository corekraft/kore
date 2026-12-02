import { describe, it } from "vitest";
import { allowed, decide } from "../../src/testing/index.js";

const as = (agent_type: string, tool_name: string, tool_input: object) =>
  decide({ agent_type, tool_name, tool_input });
const bash = (role: string, command: string) => as(role, "Bash", { command });

describe("role guard: the reader's shell allows the read forms", () => {
  it("still allows the read forms", async () => {
    for (const command of [
      "sort a.txt",
      "tree -L 2",
      "git diff HEAD~1",
      "git log --oneline -5",
      "find . -name '*.ts' -print",
      "rg foo tools",
    ]) {
      allowed(await bash("reader", command));
    }
  });
});

describe("role guard: what it does not cover", () => {
  it("other roles and sessions without a role are not bounded by it", async () => {
    allowed(
      await as("writer", "Write", { file_path: "/repo/a.ts", content: "x" }),
    );
    allowed(
      await decide({
        tool_name: "Write",
        tool_input: { file_path: "/repo/a.ts", content: "x" },
      }),
    );
  });
});

describe("role guard: the reader reads code", () => {
  it("the reader may read code", async () => {
    allowed(
      await as("reader", "Read", { file_path: "/repo/tools/kore/src/a.ts" }),
    );
    allowed(await bash("reader", "grep -r foo tools"));
    allowed(await bash("reader", "git show HEAD:README.md"));
  });
});
