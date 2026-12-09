import { describe, expect, it } from "vitest";
import { checkDeliveryBash } from "../../src/hook/index.js";

interface Case {
  name: string;
  root: string;
  cwd: string;
  command: string;
}

const verdict = ({ root, cwd, command }: Case) =>
  checkDeliveryBash("writer", false, command, root, cwd);

const CORRECT_BLOCKS: Case[] = [
  {
    name: "git -C a sibling worktree (log record 1)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3436-gate-lines",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3436-gate-lines",
    command:
      'pwd && git status --porcelain && git log --oneline -1 && echo "---OTHER---" && git -C ../issue-3436-gate-up status --porcelain && git -C ../issue-3436-gate-up log --oneline -1 && echo "---AGENTS---" && wc -l AGENTS.md',
  },
  {
    name: "a write through $HOME/../.. (log record 2)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-4037-repo",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-4037-repo",
    command:
      'grep -n "serviceSourceRepository" tools/kore/src/images/index.spec.ts; timeout 300000 mise run test-related tools/kore/src/images/service-source-repository.spec.ts tools/kore/src/images/index.spec.ts > $HOME/../../tmp/x 2>/dev/null; echo "exit $?"',
  },
  {
    name: "cd to the main checkout (log record 5)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3778-resume",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3778-resume",
    command:
      'cd /home/agent/development/corekraft/kore && git worktree list && echo --- && git log --oneline -3 issue-3778-expand-rescue && echo --- && git merge-base --is-ancestor issue-3778-expand-rescue HEAD; echo "ancestor-of-me=$?"; git log --oneline main..issue-3778-expand-rescue; echo ---; git -C .claude/worktrees/issue-3778-rescue status --short; echo ---; git diff --stat main...issue-3778-expand-rescu',
  },
  {
    name: "git -C another worktree by absolute path (log record 6)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3778-resume",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3778-resume",
    command:
      'git log --oneline -3 issue-3778-expand-rescue; echo ---; git log --oneline main..issue-3778-expand-rescue; echo ---; git merge-base --is-ancestor issue-3778-expand-rescue HEAD; echo "ancestor=$?"; echo ---; git diff --stat main...issue-3778-expand-rescue; echo ---; git -C /home/agent/development/corekraft/kore/.claude/worktrees/issue-3778-rescue status --short',
  },
  {
    name: "cd to the lanes directory (log record 20)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/migration-slicer",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/migration-slicer",
    command:
      'cd /home/agent/lanes/plan21-work/db-tickets/ && for f in db-3 db-4 db-5; do echo "=================== $f"; cat $f.md; done',
  },
  {
    name: "git -C a sibling worktree (log record 24)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3796-env",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3796-env",
    command:
      "git -C ../issue-3796-proof status --short | head; git -C ../issue-3796-proof log --oneline -2 origin/issue-3796-proof..HEAD; git merge-base --is-ancestor origin/issue-3796-proof 08cf67b9b && echo \"proof worktree contains origin tip\"; git log --oneline -1 08cf67b9b; ls tools/kore/integration/delivery/ | grep -i 'app-images'; git show origin/issue-3796-proof --name-only --format= | head -30",
  },
  {
    name: "a write that climbs out of the worktree (log record 27)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/bff-mockk-fix",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/bff-mockk-fix",
    command:
      'cd /home/agent/development/corekraft/kore/.claude/worktrees/bff-mockk-fix/undercurrent-app/bff && export JAVA_HOME=/home/agent/.local/share/mise/installs/java/temurin-25.0.2+10.0.LTS && export PATH="$JAVA_HOME/bin:$PATH" && timeout 580 ./gradlew --no-daemon test --tests \'dev.kore.bff.platform.PlatformHeaderFilterTest\' > ../../../scratchpad-red.log 2>&1; echo "exit=$?"; grep -n -i \'FAILED\\|no answe',
  },
  {
    name: "a write that climbs out of the worktree (log record 28)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3536-reset",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3536-reset/undercurrent-app",
    command:
      "cd /home/agent/development/corekraft/kore/.claude/worktrees/issue-3536-reset/undercurrent-app/bff && export JAVA_HOME=$HOME/.local/share/mise/installs/java/temurin-25.0.2+10.0.LTS && export PATH=$JAVA_HOME/bin:$PATH && ./gradlew --no-daemon test --tests 'dev.kore.bff.events.EventStreamResetTest' > ../../../scratch-reset-red.log 2>&1; echo \"exit=$?\" >> ../../../scratch-reset-red.log",
  },
  {
    name: "cd to the main checkout (log record 35)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3375-dry",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3375-dry",
    command:
      "cd /home/agent/development/corekraft/kore && node skills/bin/harness.mjs ledger archive 2026-11-22 --dry-run --json",
  },
  {
    name: "a move that climbs out of the worktree (log record 44)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3529-owner",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3529-owner",
    command:
      'mv .kore-tmp-run.txt /home/agent/development/corekraft/kore/.claude/worktrees/issue-3529-owner/../../../../../../tmp 2>/dev/null; rm -f .kore-tmp-run.txt; BFF_DIR=undercurrent-app/bff node --test --test-reporter=tap tests/bff-standards.test.mjs > /tmp/claude-1001/s/313895963071/scratchpad/red.txt 2>&1; echo "exit $?"; grep -nE "^(not )?ok|^# (tests|pass|fail)" /tmp/claude-1001/s/313895963071/scrat',
  },
  {
    name: "cd to the main checkout (log record 50)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3461-fix",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3461-fix",
    command:
      "cd /home/agent/development/corekraft/kore && ls .kore/report/ 2>/dev/null; cat .kore/report/advisor-pattern-none.json 2>/dev/null | head -200",
  },
  {
    name: "git -C another worktree by absolute path (log record 54)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3475-stack",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3475-stack",
    command:
      'git merge-base --is-ancestor 61a2ec48b 08560a3c4 && echo "stack is ancestor of delivery"; git merge-base --is-ancestor 08560a3c4 61a2ec48b && echo "delivery is ancestor of stack"; git merge-base 61a2ec48b 08560a3c4; git log --oneline -3 origin/issue-3475-delivery; git log --oneline -3 origin/issue-3425-pass; git -C /home/agent/development/corekraft/kore/.claude/worktrees/issue-3475-delivery status',
  },
  {
    name: "a write under ~/.claude/projects (log record 61)",
    root: "/home/agent/development/corekraft/kore",
    cwd: "/home/agent/development/corekraft/kore",
    command:
      'gh pr view 3429 --json body --jq .body > /tmp/claude-1001/pr3429-body.md 2>/dev/null || gh pr view 3429 --json body --jq .body > /home/agent/.claude/projects/-home-agent-development-corekraft-kore/pr3429-body.md; f=$(ls /home/agent/.claude/projects/-home-agent-development-corekraft-kore/pr3429-body.md /tmp/claude-1001/pr3429-body.md 2>/dev/null | head -1); cat "$f"',
  },
  {
    name: "a write under ~/.claude/projects (log record 75)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3958-vpsonly",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3958-vpsonly",
    command:
      'node skills/bin/harness.mjs ste check infra/plans/19-capability-tiers.md > /home/agent/.claude/projects/-home-agent-development-corekraft-kore--claude-worktrees-issue-3958-vpsonly/ste19.txt 2>&1; grep -E "^infra/plans" /home/agent/.claude/projects/-home-agent-development-corekraft-kore--claude-worktrees-issue-3958-vpsonly/ste19.txt | cut -c1-150',
  },
  {
    name: "a write under ~/.cache (log record 98)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-2049-number",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-2049-number",
    command:
      'git diff --name-only origin/main...HEAD > /home/agent/.cache/x 2>/dev/null; git diff --name-only origin/main...HEAD | xargs grep -n "0141\\|0142\\|judge-upstream-gate\\|upstream-gate" 2>/dev/null | grep -v "^tools/harness/src/judge/upstream-gate.ts" | head -80',
  },
  {
    name: "git -C another repository (log record 105)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/pr37-update",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/pr37-update",
    command:
      "pwd && git status --short | head -5 && git branch --show-current && git log --oneline -1 && ls && echo --- && ls /home/agent/development/corekraft/ && echo --- && git -C /home/agent/development/corekraft/undercurrent status --short 2>&1 | head -5; git -C /home/agent/development/corekraft/undercurrent remote -v 2>&1 | head -2",
  },
  {
    name: "a write through $PWD/../../.. (log record 111)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3934-refusals",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3934-refusals",
    command:
      'F="tools/kore/integration/delivery/app-images-verify.sh tools/kore/integration/delivery/app-images-verify.spec.ts tools/kore/integration/delivery/app-images-verify-support.ts tools/kore/integration/delivery/app-images-verify-texts.spec.ts tools/kore/integration/delivery/fixtures/app-images-caller/app-images.yml"; timeout 580 mise run test-related $F > "$PWD/../../../../../tmp/unused" 2>/dev/null; ',
  },
  {
    name: "a write under ~/.cache (log record 115)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/pr4069-fix",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/pr4069-fix",
    command:
      'git push origin pr4069-fix:issue-3923-lock > /home/agent/.cache/pr4069-push.log 2>&1; echo "exit=$?" >> /home/agent/.cache/pr4069-push.log; cat /home/agent/.cache/pr4069-push.log',
  },
  {
    name: "a copy from the lanes directory (log record 116)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-4010-name",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-4010-name/undercurrent-app",
    command:
      'cd /home/agent/development/corekraft/kore/.claude/worktrees/issue-4010-name && mkdir -p .kore && cp /home/agent/lanes/plan21-work/pr-4010-writer.md .kore/pr-body.md && grep -n "cf6419d" .kore/pr-body.md; echo ---; gh pr view 37 --repo corekraft/undercurrent --json headRefOid,state --jq \'"head \\(.headRefOid) state \\(.state)"\'; echo ---; gh pr checks 37 --repo corekraft/undercurrent 2>&1 | head -20',
  },
  {
    name: "a write that climbs out of the worktree (log record 127)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3500-suborg",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3500-suborg",
    command:
      "(timeout 300 npm --prefix tools/kore run kore -- validate --environment local --json 2>&1 > /home/agent/development/corekraft/kore/.claude/worktrees/issue-3500-suborg/../../../../../tmp/_dummy 2>/dev/null; true); timeout 300 npm --prefix tools/kore run kore -- validate --environment local --json > /tmp/claude-1001/s/642532947483/scratchpad/validate-local.json 2>/tmp/claude-1001/s/642532947483/scra",
  },
  {
    name: "a write under ~/.claude (log record 130)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/record-delivery-flag",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/record-delivery-flag",
    command:
      'timeout 600 mise run test-related tools/kore/src/platform/golden-path-args.spec.ts tools/kore/src/platform/golden-path-delivery-undercurrent.spec.ts > /home/agent/.claude/scratch-undercurrent-red-unit.txt 2>&1; echo "exit $?"; grep -E "FAIL|AssertionError|TypeError|error TS|Tests |Test Files" /home/agent/.claude/scratch-undercurrent-red-unit.txt | head -30',
  },
  {
    name: "git -C another repository by ~ (log record 132)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3584-check-wf",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-3584-check-wf",
    command:
      "ls -la ~/development/corekraft/ 2>&1; git -C ~/development/corekraft/undercurrent status 2>&1 | head -5; git -C ~/development/corekraft/undercurrent remote -v 2>&1",
  },
  {
    name: "a copy from the lanes directory (log record 146)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/pr37-body",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/pr37-body",
    command:
      "mkdir -p .kore && cp /home/agent/lanes/plan21-work/pr-37-current.md .kore/pr-body.md && git check-ignore -v .kore/pr-body.md; git status --short; git fetch origin 2>&1 | tail -2; git rev-parse origin/main; git log -1 --format='%h %s' origin/main",
  },
  {
    name: "a write under ~/development (log record 168)",
    root: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-1554-valuefiles",
    cwd: "/home/agent/development/corekraft/kore/.claude/worktrees/issue-1554-valuefiles",
    command:
      'timeout 300 mise run test-integration-kore -- integration/config/golden-path-suborg-records-chart.spec.ts > /home/agent/development/scratch-1554-red.txt 2>&1; echo "exit $?"; grep -E "✓|×|FAIL|Tests |AssertionError" /home/agent/development/scratch-1554-red.txt | head -40',
  },
];

describe("role-worktree: a command from the same log that reaches the main checkout, another worktree or another path stays blocked", () => {
  it.each(CORRECT_BLOCKS)("blocks $name", (c) => {
    expect(verdict(c)).toMatchObject({ rule: "role-worktree" });
  });
});

const WORKTREE = "/repo";

const NEARBY_BLOCKS: [string, string][] = [
  [
    "an inline script that writes a path outside",
    `node -e 'require("fs").writeFileSync("/home/agent/x", "")'`,
  ],
  [
    "an inline script that runs a shell copy to a path outside",
    `node -e 'require("child_process").execSync("cp a /etc/y")'`,
  ],
  [
    "an inline python script that opens a path under ~/.claude",
    `python3 -c "import json;json.load(open('/home/agent/.claude/projects/p/tool-results/x.txt'))"`,
  ],
  [
    "a sed -i file operand outside",
    "sed -i s/a/b/ /home/agent/development/corekraft/kore/.claude/worktrees/other/x",
  ],
  ["a sed redirect outside", "sed s/a/b/ > /home/agent/x"],
  ["a git environment assignment", "GIT_DIR=../other/.git git commit -m x"],
  [
    "an age key file in an environment assignment",
    "SOPS_AGE_KEY_FILE=/Users/jun/.config/sops/age/keys.txt cp a b",
  ],
  [
    "a kubeconfig in an environment assignment",
    "KUBECONFIG=/Users/jun/.kube/config cp a b",
  ],
  [
    "a module in NODE_OPTIONS of an environment assignment",
    "NODE_OPTIONS=--require=/Users/jun/x/evil.js touch a",
  ],
  [
    "another home in an environment assignment",
    "HOME=/Users/jun/other git commit -m x",
  ],
  [
    "a heredoc body that goes to a file by redirect",
    "cat <<'EOF' > out.sh\ntouch /Users/jun/y\nEOF",
  ],
  [
    "a heredoc body that goes to a file before the heredoc",
    "cat > out.sh <<'EOF'\ntouch /Users/jun/y\nEOF",
  ],
  [
    "a heredoc body that tee writes to a file",
    "tee out.sh <<'EOF'\ntouch /Users/jun/y\nEOF",
  ],
  [
    "an inline script path with escaped slashes",
    `node -e 'require("fs").rmSync("\\/Users\\/jun\\/x")'`,
  ],
  [
    "an inline script path of one component",
    `node -e 'require("fs").rmSync("/Users")'`,
  ],
  ["a write through ${HOME}", "cat a > ${HOME}/x"],
  ["a file URL", "cp a file:///etc/x"],
  [
    "a cd to the main checkout after a heredoc",
    "cat > a <<'EOF'\nbody\nEOF\ncd /home/agent/development/corekraft/kore",
  ],
  [
    "a heredoc that an interpreter reads",
    "python3 - <<'EOF'\ncp a /etc/y\nEOF",
  ],
  ["a heredoc that cat pipes to bash", "cat <<'EOF' | bash\ncp a /etc/y\nEOF"],
  ["a heredoc with an unquoted delimiter", "cat > a <<EOF\ncp a /etc/y\nEOF"],
];

describe("role-worktree: a nearby command that does reach outside stays blocked", () => {
  it.each(NEARBY_BLOCKS)("blocks %s", (_name, command) => {
    expect(
      checkDeliveryBash("writer", false, command, WORKTREE, WORKTREE),
    ).toMatchObject({ rule: "role-worktree" });
  });
});
