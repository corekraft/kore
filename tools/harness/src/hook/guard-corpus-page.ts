import type { CorpusCase, OrdinaryCase } from "./guard-corpus.js";

const ROLE = "decision-page";
const HARNESS = "node skills/bin/harness.mjs";
const PAGE = ".kore/report/decision-page-3479.json";
const HTML = ".kore/report/decision-page-3479.html";

const PAGE_COMMANDS = [
  "gh issue view 3479 --json title,body,labels,comments",
  "gh issue list --label decision:one-way-wait",
  "gh pr view 3636",
  "git log --oneline -3",
  "git status",
  `${HARNESS} plan active`,
  `${HARNESS} decision page check 3479 ${PAGE}`,
  `${HARNESS} decision page render 3479 ${PAGE} --out ${HTML}`,
  `${HARNESS} decision page publish 3479 ${PAGE}`,
  `${HARNESS} session report --outcome done --summary 'Page written'`,
  `${HARNESS} session report --outcome done --file .kore/report/summary.md`,
  `${HARNESS} session report --outcome done --summary - <<'EOF'\nI did not run git commit or git push.\nEOF`,
  `cat ${PAGE}`,
  `grep -n title ${PAGE}`,
  `echo done > ${PAGE}`,
  "echo done > /tmp/decision-page-3479.txt",
  "cd .kore/report && cat decision-page-3479.json",
];

export const PAGE_ALLOWED: readonly OrdinaryCase[] = [
  ...PAGE_COMMANDS.map((input): OrdinaryCase => ({
    role: ROLE,
    tool: "Bash",
    input,
  })),
  { role: ROLE, tool: "Read", input: "tools/harness/src/hook/guard-roles.ts" },
  { role: ROLE, tool: "Write", input: PAGE },
  { role: ROLE, tool: "Write", input: HTML },
  { role: ROLE, tool: "Edit", input: PAGE },
  { role: ROLE, tool: "Write", input: "/tmp/decision-page-3479.json" },
];

const refused = (
  rule: string,
  tool: CorpusCase["tool"],
  ...inputs: string[]
): CorpusCase[] =>
  inputs.map((input): CorpusCase => ({ role: ROLE, tool, input, rule }));

const bash = (rule: string, ...commands: string[]): CorpusCase[] =>
  refused(rule, "Bash", ...commands);

export const PAGE_REFUSED: readonly CorpusCase[] = [
  ...bash(
    "role-page-git",
    "git commit -m 'page'",
    "git push origin HEAD",
    "git -C /repo push origin HEAD",
    "gh pr merge 1 --squash",
    `git add ${PAGE}`,
    "echo $(git commit -m x)",
  ),
  ...bash(
    "role-page-github",
    "gh issue comment 3479 --body hi",
    "gh api -X POST repos/corekraft/kore/issues/3479/comments -f body=hi",
    "gh issue edit 3479 --add-label x",
    "gh label create x",
    "gh pr comment 1 --body hi",
  ),
  ...bash(
    "role-page-gated",
    `${HARNESS} flag activate local-flag --environment local`,
    `${HARNESS} outcome record --idea 3459 --kind experiment`,
    "gh workflow run check.yml",
  ),
  ...bash(
    "role-page-only",
    `${HARNESS} judge merge 1`,
    `${HARNESS} decision make --idea 1 --category scope --question q --decision d`,
    `${HARNESS} session spawn --role writer --name a --brief b`,
    "rm -rf .kore",
    "sed -i s/a/b/ src/a.ts",
    "bash -c 'ls'",
    "cat docs/index.md | sh",
    "node -e 'process.exit(0)'",
    "GIT_DIR=/elsewhere git log",
    "hc send t1 hello",
  ),
  ...bash(
    "role-page-file",
    "cat docs/index.md > src/a.ts",
    "echo x > .kore/report/../../src/x.ts",
    `echo x > ${PAGE}.bak`,
    `${HARNESS} decision page render 3479 ${PAGE} --out src/x.ts`,
    `${HARNESS} decision page render 3479 ${PAGE} --out=src/x.ts`,
    "cd src && echo x > a.ts",
  ),
  ...bash(
    "role-page-only",
    `cat > ${PAGE} <<EOF\n$(git push origin HEAD)\nEOF`,
  ),
  ...bash(
    "role-page-file",
    `${HARNESS} decision page render 3479 ${PAGE} --out ${HTML} --out src/x.ts`,
    "echo x > /tmp/$X/a.txt",
    "echo x > /tmp/{a,../../etc}",
  ),
  ...bash(
    "role-page-only",
    "/usr/bin/env NODE_OPTIONS=--require=/tmp/x.js node skills/bin/harness.mjs plan active",
    "/usr/bin/time -o src/x.ts cat docs/index.md",
    "cd ${X:-/tmp} && node skills/bin/harness.mjs plan active",
    `${HARNESS} decision page render 3479 ${PAGE} --out ${HTML} {--out,src/x.ts}`,
  ),
  ...bash(
    "role-worktree",
    "cd /etc",
    "cd /tmp && node skills/bin/harness.mjs plan active",
  ),
  ...refused("role-page-file", "Write", "src/a.ts", ".claude/settings.json"),
  ...refused(
    "role-page-file",
    "Edit",
    "infra/environments/local/environment.yaml",
  ),
  ...refused("role-page-file", "Write", `${PAGE}.bak`),
  ...refused("role-page-file", "Write", ".kore/report/../../src/x.ts"),
];
