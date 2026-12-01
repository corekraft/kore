import { describe, it } from "vitest";
import { allowed, blocked, decide } from "../../src/testing/index.js";

const as = (agent_type: string, tool_name: string, tool_input: object) =>
  decide({ agent_type, tool_name, tool_input });
const bash = (role: string, command: string) => as(role, "Bash", { command });
const write = (role: string, file_path: string) =>
  as(role, "Write", { file_path, content: "x" });

describe("the judge's reads pass", () => {
  for (const role of ["judge"]) {
    it(`${role}: reading, the harness and null redirects pass`, async () => {
      for (const command of [
        "gh pr diff 12",
        "gh pr checks 12",
        "git diff main...HEAD 2>/dev/null",
        "git log --oneline -5",
        "node skills/bin/harness.mjs plan active > /dev/null",
        "node skills/bin/harness.mjs flag audit",
        "node skills/bin/harness.mjs session tier writer",
      ]) {
        allowed(await bash(role, command));
      }
    });
  }
});

describe("role-worktree: a delivery role works only in its own worktree", () => {
  it("holds the judge's file tools to the same worktree bound as the writer's", async () => {
    blocked(await write("judge", "/elsewhere/kore/a.ts"), "role-worktree");
    allowed(await write("judge", "/repo/tools/a.ts"));
  });

  it("blocks files outside the worktree, through .., and in the main checkout", async () => {
    blocked(await write("writer", "/elsewhere/kore/a.ts"), "role-worktree");
    blocked(await write("writer", "/repo/../main/a.ts"), "role-worktree");
    blocked(
      await as("writer", "Edit", {
        file_path: "/elsewhere/a.ts",
        old_string: "a",
        new_string: "b",
      }),
      "role-worktree",
    );
  });

  it("blocks shell commands that write, cd or run git outside the worktree", async () => {
    for (const command of [
      "cp a /elsewhere/b",
      "mv a /elsewhere/b",
      "rm /elsewhere/b",
      "touch /elsewhere/b",
      "echo x > /elsewhere/b",
      "echo x >/elsewhere/b",
      "cat a | tee /elsewhere/b",
      "mkdir ../sibling",
      "git -C /elsewhere commit -am x",
      "cd /elsewhere && git push",
      'node -e \'require("fs").writeFileSync("/elsewhere/b", "x")\'',
    ]) {
      blocked(await bash("writer", command), "role-worktree");
    }
  });

  it("allows work inside the worktree and scratch space in tmp", async () => {
    allowed(await write("writer", "/repo/tools/a.ts"));
    allowed(await write("writer", "tools/a.ts"));
    for (const command of [
      "git commit -am x",
      "git push -u origin HEAD",
      "git -C /repo status",
      "cd /repo/tools/harness && npx vitest run",
      "echo x > notes.md",
      "cp a /repo/b",
      "echo x > /tmp/scratch.txt",
      "node -e 'process.exit(0)'",
      "npx vitest run 2>/dev/null",
    ]) {
      allowed(await bash("writer", command));
    }
  });
});

describe("the judge precheck", () => {
  it("lets the judge run its precheck", async () => {
    allowed(
      await bash(
        "judge",
        "node skills/bin/harness.mjs judge precheck 42 --json",
      ),
    );
  });

  it("still lets a writer set a variable for a test run, since no harness allowlist applies to it", async () => {
    allowed(await bash("writer", "KORE_TEST_WORKERS=2 npx vitest run"));
    allowed(await bash("judge", "grep export README.md"));
  });
});

describe("judge: ordinary commands pass", () => {
  const H = "node skills/bin/harness.mjs judge precheck 42";

  it("ordinary judge commands still pass", async () => {
    for (const command of [
      `${H} --reviewer r --json`,
      "node skills/bin/harness.mjs ledger list",
      "gh pr view 42 --json body",
      "git log --oneline -5",
      "gh pr checks 42 && git status",
    ]) {
      allowed(await bash("judge", command));
    }
  });
});
