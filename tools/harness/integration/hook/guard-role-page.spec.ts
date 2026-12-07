import { describe, expect, it } from "vitest";
import { checkPage } from "../../src/hook/index.js";

const ROOT = "/repo";
const HARNESS = "node skills/bin/harness.mjs";
const PAGE = ".kore/report/decision-page-3479.json";
const HTML = ".kore/report/decision-page-3479.html";

const bash = (command: string, cwd: string = ROOT) =>
  checkPage("Bash", { command }, { root: ROOT, cwd });

const write = (tool: string, path: string) =>
  checkPage(tool, { file_path: path, content: "x" }, { root: ROOT, cwd: ROOT });

const ruleOf = (finding: ReturnType<typeof bash>) =>
  finding === null ? null : finding.rule;

describe("checkPage: the page commands the role runs", () => {
  it.each([
    `${HARNESS} decision page check 3479 ${PAGE}`,
    `${HARNESS} decision page render 3479 ${PAGE} --out ${HTML}`,
    `${HARNESS} decision page render 3479 ${PAGE} --out=${HTML}`,
    `${HARNESS} decision page publish 3479 ${PAGE}`,
    `${HARNESS} session report --outcome done --summary 'page written'`,
    `${HARNESS} session report --outcome done --file .kore/report/out.md`,
  ])("lets the role run %j", (command) => {
    expect(bash(command)).toBeNull();
  });

  it("lets the role run a read-only harness command", () => {
    expect(bash(`${HARNESS} plan active`)).toBeNull();
  });

  it("lets the role read an issue and a pull request", () => {
    expect(
      bash("gh issue view 3479 --json title,body,labels,comments"),
    ).toBeNull();
    expect(bash("gh pr view 3636")).toBeNull();
  });

  it("lets a session report carry a heredoc body that names a refused command as prose", () => {
    expect(
      bash(
        `${HARNESS} session report --outcome done --summary - <<'EOF'\nI did not run git commit or git push.\nEOF`,
      ),
    ).toBeNull();
  });
});

describe("checkPage: a git commit, a push and a merge are refused", () => {
  it.each([
    "git commit -m 'page'",
    "git push origin HEAD",
    "git -C /repo push origin HEAD",
    "gh pr merge 1 --squash",
    "git add .kore/report/decision-page-3479.json",
    "echo $(git commit -m x)",
  ])("refuses %j under role-page-git", (command) => {
    expect(ruleOf(bash(command))).toBe("role-page-git");
  });
});

describe("checkPage: a GitHub write is refused", () => {
  it.each([
    "gh issue comment 3479 --body hi",
    "gh api -X POST repos/corekraft/kore/issues/3479/comments -f body=hi",
    "gh issue edit 3479 --add-label x",
    "gh label create x",
    "gh pr comment 1 --body hi",
  ])("refuses %j under role-page-github", (command) => {
    expect(ruleOf(bash(command))).toBe("role-page-github");
  });
});

describe("checkPage: a flag activation or an outcome record is refused", () => {
  it.each([
    `${HARNESS} flag activate local-flag --environment local`,
    `${HARNESS} outcome record --idea 3459 --kind experiment`,
    "gh workflow run check.yml",
  ])("refuses %j under role-page-gated", (command) => {
    expect(ruleOf(bash(command))).toBe("role-page-gated");
  });
});

describe("checkPage: any other command is refused", () => {
  it.each([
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
  ])("refuses %j under role-page-only", (command) => {
    expect(ruleOf(bash(command))).toBe("role-page-only");
  });
});

describe("checkPage: a write names only the two report files or the scratchpad", () => {
  it.each([
    `echo hi > ${PAGE}`,
    `cat docs/index.md > .kore/report/decision-page-3479.html`,
    "echo hi > /tmp/decision-page-3479.txt",
  ])("lets a shell write to %j", (command) => {
    expect(bash(command)).toBeNull();
  });

  it.each([
    "cat docs/index.md > src/a.ts",
    "echo x > .kore/report/../../src/x.ts",
    "echo x > .kore/report/decision-page-3479.txt",
    `${HARNESS} decision page render 3479 ${PAGE} --out src/x.ts`,
    `${HARNESS} decision page render 3479 ${PAGE} --out=src/x.ts`,
    `${HARNESS} decision page render 3479 ${PAGE} --out ${HTML} --out src/x.ts`,
    "echo x > /tmp/$X/a.txt",
    "echo x > /tmp/{a,../../etc}",
  ])("refuses %j under role-page-file", (command) => {
    expect(ruleOf(bash(command))).toBe("role-page-file");
  });

  it("refuses a write into a different directory the role entered by cd", () => {
    expect(ruleOf(bash("cd src && echo x > a.ts"))).toBe("role-page-file");
  });
});

describe("checkPage: an unquoted heredoc body is not data, so the commands in it are checked", () => {
  it("refuses a git push that an unquoted heredoc body would run", () => {
    const finding = bash(`cat > ${PAGE} <<EOF\n$(git push origin HEAD)\nEOF`);
    expect(finding).not.toBeNull();
    expect(finding?.rule).toMatch(/^role-page-/);
  });
});

describe("checkPage: a wrapper, an expansion or a brace word that could hide a call is refused", () => {
  it.each([
    "/usr/bin/env NODE_OPTIONS=--require=/tmp/x.js node skills/bin/harness.mjs plan active",
    "/usr/bin/time -o src/x.ts cat docs/index.md",
    "cd ${X:-/tmp} && node skills/bin/harness.mjs plan active",
    `${HARNESS} decision page render 3479 ${PAGE} --out ${HTML} {--out,src/x.ts}`,
  ])("refuses %j under role-page-only", (command) => {
    expect(ruleOf(bash(command))).toBe("role-page-only");
  });
});

describe("checkPage: a cd that leaves the worktree is refused", () => {
  it("refuses cd to a path outside the worktree under role-worktree", () => {
    expect(ruleOf(bash("cd /etc"))).toBe("role-worktree");
  });

  it("refuses a harness command run after a cd into the scratchpad, where a relative harness path would resolve", () => {
    expect(
      ruleOf(bash("cd /tmp && node skills/bin/harness.mjs plan active")),
    ).toBe("role-worktree");
  });

  it("refuses a command that starts in a directory outside the worktree", () => {
    expect(ruleOf(bash(`${HARNESS} plan active`, "/tmp/x"))).toBe(
      "role-worktree",
    );
  });

  it("lets the role cd back into the worktree and run its harness command", () => {
    expect(bash(`cd /repo && ${HARNESS} plan active`, "/tmp/x")).toBeNull();
  });
});

describe("checkPage: the Write, Edit and NotebookEdit tools", () => {
  it.each([
    ["Write", PAGE],
    ["Write", HTML],
    ["Edit", PAGE],
    ["Write", `/tmp/decision-page-3479.json`],
  ])("lets %s write %s", (tool, path) => {
    expect(write(tool, path)).toBeNull();
  });

  it.each([
    ["Write", "src/a.ts"],
    ["Edit", "infra/environments/local/environment.yaml"],
    ["Write", ".claude/settings.json"],
    ["Write", ".kore/report/decision-page-3479.txt"],
    ["Write", ".kore/report/../../src/x.ts"],
    ["Write", `${ROOT}/src/a.ts`],
    ["NotebookEdit", "docs/index.md"],
  ])("refuses %s to %s under role-page-file", (tool, path) => {
    expect(ruleOf(write(tool, path))).toBe("role-page-file");
  });

  it("names its path in the NotebookEdit tool through notebook_path", () => {
    expect(
      checkPage(
        "NotebookEdit",
        { notebook_path: "docs/index.md" },
        { root: ROOT, cwd: ROOT },
      ),
    ).toMatchObject({ rule: "role-page-file" });
  });

  it("lets the role read any file, since reads are not bounded to the report", () => {
    expect(
      checkPage(
        "Read",
        { file_path: "docs/index.md" },
        { root: ROOT, cwd: ROOT },
      ),
    ).toBeNull();
  });
});
