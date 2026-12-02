import type { OrdinaryCase } from "./guard-corpus.js";

const JUDGMENT_COMMANDS = [
  "gh pr view 1",
  "gh pr list --state open",
  "gh pr checks 1",
  "gh pr diff 1",
  "gh issue view 873",
  "gh issue list --label ready-for-agent",
  "git log --oneline origin/main -5",
  "git diff origin/main...HEAD",
  "git show HEAD",
  "git status",
  "node skills/bin/harness.mjs plan active",
  "node skills/bin/harness.mjs idea show 7",
  "node skills/bin/harness.mjs ledger list",
  "grep -rn judgment docs",
  "rg judgment tools/harness/src",
];

export const JUDGMENT_ALLOWED: readonly OrdinaryCase[] = [
  ...JUDGMENT_COMMANDS.map((input): OrdinaryCase => ({
    role: "judgment",
    tool: "Bash",
    input,
  })),
  { role: "judgment", tool: "Read", input: "docs/index.md" },
  { role: "judgment", tool: "Grep", input: "docs", pattern: "plan" },
  { role: "judgment", tool: "Glob", input: "docs/decisions" },
];
