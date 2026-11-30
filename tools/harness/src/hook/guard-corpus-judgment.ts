// The judgment role's corpus cases (ADR 0121, #873): the reads it needs must keep running. guard-corpus.ts
// runs them through the hook. Its refusals (every write, git mutation and gh mutation) left the corpus with
// #2676 G1a: the role definition bounds the role now (#2763, option b).
import type { OrdinaryCase } from "./guard-corpus.js";

/** The reads the judgment role needs, allowed by their exact argv shape. */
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

/** Every call the judgment role keeps: the commands above and the file-tool reads. */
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
