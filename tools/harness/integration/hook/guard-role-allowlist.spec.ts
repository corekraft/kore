import { describe, it } from "vitest";
import { allowed, blocked, decide } from "../../src/testing/index.js";

const bash = (agent_type: string, command: string) =>
  decide({ agent_type, tool_name: "Bash", tool_input: { command } });

describe("judge: ordinary commands still pass", () => {
  it("still lets the judge run its ordinary commands", async () => {
    for (const command of [
      "node skills/bin/harness.mjs judge precheck 42 --reviewer r --json",
      "node skills/bin/harness.mjs ledger list --json",
      "node skills/bin/harness.mjs idea list",
      "gh pr view 42 --json body",
      "gh pr diff 42",
      "git log --oneline -5",
      "git diff main...HEAD -- tools",
      "git diff main...HEAD | grep foo | head -20",
      "gh pr checks 42 2>&1",
      "find . -name '*.ts'",
    ]) {
      allowed(await bash("judge", command));
    }
  });

  it("leaves the writer unbounded by the allowlist", async () => {
    allowed(await bash("writer", "make test"));
    allowed(await bash("writer", "/bin/bash -c 'touch a'"));
  });
});

const NOTIFY = [
  "node skills/bin/harness.mjs session notify w3:p1 --outcome done",
  "node skills/bin/harness.mjs session notify w3:p1 --outcome blocked",
];

describe("judge: the finish notification and benign reads", () => {
  it("judge: may notify a pane with an outcome of done or blocked", async () => {
    for (const command of NOTIFY) {
      allowed(await bash("judge", command));
    }
  });

  it("allows an allowlisted read in the background: it still runs only an allowlisted command, so `&` adds no write", async () => {
    for (const role of ["judge"]) {
      allowed(await bash(role, "echo x &"));
      allowed(await bash(role, "git log --oneline -3 &"));
    }
  });

  it("allows git reads whose options merely share a prefix with a writing option", async () => {
    for (const command of [
      "git diff --exit-code main",
      "git grep --context=3 foo",
      "git log --exclude='refs/tags/*' --oneline",
      "git grep --extended-regexp foo",
    ]) {
      allowed(await bash("judge", command));
    }
  });
});

const READ_COMMANDS = [
  "sed -n 1,40p AGENTS.md",
  "sed -n s/a/b/gp AGENTS.md",
  "paste - -",
  "cut -c1-200 AGENTS.md",
  "uniq -c",
  "wc -l AGENTS.md",
  "tr a-z A-Z",
  "awk '{print $1}' AGENTS.md",
  "T=/tmp/x",
];
const ROLES_WITH_READS = ["judge"];

describe("the retro's read commands pass for every role the allowlist names", () => {
  for (const role of ROLES_WITH_READS) {
    it(`${role}: runs each read command`, async () => {
      for (const command of READ_COMMANDS) {
        allowed(await bash(role, command));
      }
    });
  }
});

describe("the judge's cd, which leaves the worktree, is refused as the writer's is (#2859)", () => {
  it("refuses a judge's cd to the transcripts directory under role-worktree", async () => {
    blocked(
      await bash("judge", "cd /Users/jun/.claude/projects/x"),
      "role-worktree",
    );
  });
});
