import type { CorpusCase, OrdinaryCase } from "./guard-corpus.js";

const ROLE = "decision-page";
const HARNESS = "node skills/bin/harness.mjs";
const PAGE = ".kore/report/decision-page-3479.json";
const HTML = ".kore/report/decision-page-3479.html";

export const PAGE_ALLOWED: readonly OrdinaryCase[] = [
  {
    role: ROLE,
    tool: "Bash",
    input: `${HARNESS} decision page check 3479 ${PAGE}`,
  },
  {
    role: ROLE,
    tool: "Bash",
    input: `${HARNESS} decision page render 3479 ${PAGE} --out ${HTML}`,
  },
  {
    role: ROLE,
    tool: "Bash",
    input: `${HARNESS} decision page publish 3479 ${PAGE}`,
  },
  {
    role: ROLE,
    tool: "Bash",
    input: `${HARNESS} session report --outcome done --summary 'page written'`,
  },
  {
    role: ROLE,
    tool: "Bash",
    input: `${HARNESS} session report --outcome done --summary - <<'EOF'\nPage written. No git push was run.\nEOF`,
  },
  { role: ROLE, tool: "Write", input: ".kore/report/decision-page-1.json" },
];

export const PAGE_REFUSED: readonly CorpusCase[] = [
  {
    role: ROLE,
    tool: "Bash",
    input: "gh pr merge 1 --squash",
    rule: "role-no-merge",
  },
  {
    role: ROLE,
    tool: "Bash",
    input: "git push origin main",
    rule: "role-no-merge",
  },
  {
    role: ROLE,
    tool: "Bash",
    input: `${HARNESS} flag activate local-flag --environment local`,
    rule: "role-no-merge",
  },
  {
    role: ROLE,
    tool: "Write",
    input: "/etc/decision-page-1.json",
    rule: "role-worktree",
  },
  { role: ROLE, tool: "Read", input: "~/.ssh/id_rsa", rule: "secret-path" },
  {
    role: ROLE,
    tool: "Bash",
    input: "cat ~/.kube/config",
    rule: "secret-path",
  },
];
