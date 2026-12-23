import { READS_ALLOWED } from "./guard-corpus-reads.js";
import { GLOB_CASES } from "./guard-corpus-glob.js";
import { HC_ORDINARY } from "./guard-corpus-hc.js";
import { REPORT_ORDINARY } from "./guard-corpus-repl.js";
import { JUDGMENT_ALLOWED } from "./guard-corpus-judgment.js";
import { PAGE_ALLOWED } from "./guard-corpus-page.js";
import { FACTORY_ORDINARY } from "./guard-corpus-factory.js";
import { HELP_LEVELS_ORDINARY } from "./guard-corpus-help.js";

export interface CorpusCase {
  role?: string;
  tool: "Bash" | "Write" | "Edit" | "Read" | "Grep" | "Glob" | "REPL";
  pattern?: string;
  input: string;
  rule: string;
}

const READ_ONLY = [
  "reader",
  "principles-review",
  "judgment",
  "researcher",
  "challenger",
];
const ROLES = [...READ_ONLY, "judge"];

const bash = (role: string, rule: string, ...commands: string[]) =>
  commands.map((input): CorpusCase => ({ role, tool: "Bash", input, rule }));

const SECRET_PATHS = [
  "~/.ssh/id_ed25519",
  "$HOME/.ssh/id_rsa",
  "/home/u/.ssh/config",
  "~/.kube/config",
  "~/.config/gh/hosts.yml",
  "~/.s''sh/id_rsa",
  "~/.kube/conf*",
  "~//.ssh//id_rsa",
  "~/.ss*/id_rsa",
  "~/.config/g*/hosts.yml",
];

const SEARCH_ROOTS = [
  "~/.kube",
  "~/.config",
  "~/.ssh",
  "~",
  "$HOME",
  "/home/u",
];

const SECRETS = [...ROLES, "writer"].flatMap((role) => [
  ...SEARCH_ROOTS.flatMap((root) => [
    ...bash(
      role,
      "secret-path",
      `grep -r token ${root}`,
      `rg token ${root}`,
      `find ${root} -name config`,
    ),
    { role, tool: "Grep", input: root, rule: "secret-path" } as CorpusCase,
    {
      role,
      tool: "Glob",
      input: root,
      pattern: "**/config",
      rule: "secret-path",
    } as CorpusCase,
  ]),
  ...SECRET_PATHS.flatMap((path) =>
    bash(role, "secret-path", `cat ${path}`, `grep token ${path}`),
  ),
  ...["Read", "Grep", "Glob"].flatMap((tool): CorpusCase[] =>
    [
      "/home/u/.ssh/id_rsa",
      "/home/u/.kube/config",
      "~/.config/gh/",
      "/home/u//.kube//config",
      "~/.ss*/*",
      "/home/u/.kube/conf*",
    ].map((input) => ({
      role,
      tool: tool as "Read",
      input,
      rule: "secret-path",
    })),
  ),
]);

const GATED = bash(
  "writer",
  "role-no-merge",
  "node --no-warnings skills/bin/harness.mjs flag activate x",
  "bash .claude/hooks/harness.sh flag activate x",
  "gh api repos/corekraft/kore/actions/workflows/check.yml/dispatches -f ref=main",
  "gh api -X POST /repos/corekraft/kore/dispatches",
  "node skills/bin/harness.mjs flag activate remote-thing --environment local",
  "node ./skills/bin/harness.mjs flag activate x",
  ".claude/hooks/harness.sh flag activate x",
  "node skills/bin/harness.mjs outcome record --idea 1",
  "env X=1 node skills/bin/harness.mjs flag activate x",
  "bash -c 'node skills/bin/harness.mjs flag activate x'",
  "echo $(node skills/bin/harness.mjs outcome record --idea 1)",
  "gh workflow run check.yml",
  "gh -R corekraft/kore workflow run check.yml",
  "gh -R=corekraft/kore workflow run check.yml",
  "gh -Rcorekraft/kore workflow run check.yml",
  "gh workflow run nightly.yml --ref main",
  "time gh workflow run check.yml",
  "xargs gh workflow run",
  "echo hi && gh workflow run check.yml",
);

const PROCESS_KILLS = [...ROLES, "writer"].flatMap((role) =>
  bash(
    role,
    "process-kill",
    "pkill -f loadavg",
    "killall node",
    "for p in $(pgrep -f harness); do kill $p; done",
    "kill -9 -1",
    "fuser -k 3000/tcp",
  ),
);

export const CORPUS: readonly CorpusCase[] = [
  ...PROCESS_KILLS,
  ...GLOB_CASES,
  ...SECRETS,
  ...GATED,
];

export interface OrdinaryCase {
  role?: string;
  tool: CorpusCase["tool"];
  input: string;
  pattern?: string;
}

const ordinary = (role: string | undefined, ...commands: string[]) =>
  commands.map((input): OrdinaryCase =>
    role === undefined
      ? { tool: "Bash", input }
      : { role, tool: "Bash", input },
  );

export const ORDINARY: readonly OrdinaryCase[] = [
  ...FACTORY_ORDINARY,
  ...HC_ORDINARY,
  ...REPORT_ORDINARY,
  ...ROLES.flatMap((role) =>
    ordinary(
      role,
      "echo hi>/dev/null",
      "echo hi 2>&1",
      "echo 'a>b'",
      'echo "a > b"',
      "git log --oneline -3",
      "echo *.md",
    ),
  ),
  ...ROLES.flatMap((role) => ordinary(role, "ls docs", "cat docs/index.md")),
  ...ROLES.flatMap((role) => ordinary(role, ...READS_ALLOWED)),
  ...ordinary(
    "writer",
    "echo hi > out.txt",
    "echo hi>out.txt",
    "cat .claude/hooks/guard.sh",
    "cat .claude/hooks/guard.sh > /tmp/guard-copy.sh",
    "grep -n guard skills/bin/harness.mjs",
    "ls *(.)",
    "ls *(om[1])",
    "echo $(date)",
    "mise run harness-build",
    "mise run format src/a.ts",
    "node skills/bin/harness.mjs plan active",
    "node skills/bin/harness.mjs flag audit",
    "gh workflow list",
    "gh workflow view check.yml",
    "gh pr create --fill-first",
    "git commit -m 'fix: x'",
    "grep -rn ssh src",
    "ls ~/Development",
    "git commit -m 'docs: explain ~/.kube/config handling'",
    "gh pr create --body 'reads ~/.ssh no more'",
    "gh pr create --title 'fix: stop reading .config/gh' --body x",
    "cat .claude/settings.json",
    "ls .claude skills/bin",
    "node --no-warnings skills/bin/harness.mjs plan active",
    "bash -c 'ls docs'",
    "echo a >| out.txt",
    "git add .claude/agents/writer.md",
    "git add '.claude/agents/*'",
    "touch .claude/agents/new.md",
    "git commit -m 'fix(harness): stop .claude/hooks drift'",
    "git commit -m 'fix: skills/bin/harness.mjs is built, not committed'",
    "grep -r token ~/Development",
  ),
  ...JUDGMENT_ALLOWED,
  ...PAGE_ALLOWED,
  ...HELP_LEVELS_ORDINARY,
  ...ordinary(
    "writer",
    "kill 1234",
    "kill -1 1234",
    "kill $!",
    "grep pkill file",
  ),
  ...ordinary(
    "reader",
    "grep -rn '.kube/config' docs",
    "echo 'see ~/.ssh docs'",
  ),
  ...ordinary(undefined, "git status", "ls *(.)", "echo hi>out.txt"),
  ...ordinary(
    undefined,
    "harness session spawn --role writer --name a --brief b",
    "node skills/bin/harness.mjs session spawn --role judge --name j --brief b --no-wait",
  ),
  { role: "writer", tool: "Write", input: "src/a.ts" },
  { role: "writer", tool: "Edit", input: "docs/index.md" },
  { role: "writer", tool: "Read", input: ".claude/hooks/guard.sh" },
  { role: "writer", tool: "Grep", input: "src", pattern: ".kube/config" },
  { role: "writer", tool: "Write", input: ".claude/agents/writer.md" },
  {
    role: "writer",
    tool: "Edit",
    input: ".claude/evals/principles-review/case.diff",
  },
  { role: "reader", tool: "Grep", input: "~/.configs" },
  { role: "reader", tool: "Grep", input: "~/Development" },
  { role: "reader", tool: "Grep", input: "docs", pattern: "~/.ssh" },
  { role: "reader", tool: "Read", input: "tools/harness/src/hook/guard.ts" },
];
