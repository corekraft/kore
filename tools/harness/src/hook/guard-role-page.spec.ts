import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkPage } from "./guard-role-page.js";
import { readMayRun, reportShell, unquotedReport } from "./guard-role-allow.js";
import { leavesWorktree } from "./guard-role-delivery.js";
import { expand, mergesPr, withSubstitutions } from "./guard-role-merge.js";
import { redirectTargets, setsEnvironment } from "./guard-role-writes.js";
import { block } from "./guard-verdict.js";

vi.mock("./guard-shell.js", () => ({
  commandOf: (tokens: readonly string[]) => ({
    name: tokens[0] ?? "",
    args: tokens.slice(1),
  }),
}));
vi.mock("./guard-verdict.js", () => ({
  block: (rule: string, message: string) => ({
    action: "block",
    rule,
    message,
  }),
}));
vi.mock("./guard-role-allow.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-allow.js")>()),
  readMayRun: vi.fn(),
  reportShell: vi.fn(),
  unquotedReport: vi.fn(),
}));
vi.mock("./guard-role-delivery.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-delivery.js")>()),
  leavesWorktree: vi.fn(),
}));
vi.mock("./guard-role-merge.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-merge.js")>()),
  expand: vi.fn(),
  mergesPr: vi.fn(),
  withSubstitutions: vi.fn(),
}));
vi.mock("./guard-role-writes.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-writes.js")>()),
  redirectTargets: vi.fn(),
  setsEnvironment: vi.fn(),
}));

const ROOT = "/repo";
const PAGE = ".kore/report/decision-page-3479.json";

const bash = (command: string, cwd: string = ROOT) =>
  checkPage("Bash", { command }, { root: ROOT, cwd });

beforeEach(() => {
  vi.mocked(unquotedReport).mockReturnValue(undefined);
  vi.mocked(reportShell).mockImplementation((command) => command);
  vi.mocked(withSubstitutions).mockImplementation((command) => [
    command.split(" "),
  ]);
  vi.mocked(expand).mockImplementation((segment) => [[...segment]]);
  vi.mocked(mergesPr).mockReturnValue(false);
  vi.mocked(setsEnvironment).mockReturnValue(false);
  vi.mocked(redirectTargets).mockReturnValue([]);
  vi.mocked(readMayRun).mockReturnValue(true);
  vi.mocked(leavesWorktree).mockReturnValue(undefined);
});

describe("checkPage: the Bash wiring", () => {
  it("sends the command through the report shell and the substitution expansion", () => {
    bash("node skills/bin/harness.mjs plan active");

    expect(reportShell).toHaveBeenCalledWith(
      "node skills/bin/harness.mjs plan active",
    );
    expect(withSubstitutions).toHaveBeenCalledWith(
      "node skills/bin/harness.mjs plan active",
    );
  });

  it("lets a line the read allowlist allows through", () => {
    expect(bash("ls docs")).toBeNull();
  });

  it("asks the read check for the read-only harness commands and the session report", () => {
    bash("rm -rf x");

    expect(readMayRun).toHaveBeenCalledWith(
      ["rm", "-rf", "x"],
      expect.arrayContaining(["plan active", "session report"]),
    );
  });

  it("refuses a line the read allowlist does not allow under role-page-only", () => {
    vi.mocked(readMayRun).mockReturnValue(false);

    expect(bash("rm -rf x")).toMatchObject({ rule: "role-page-only" });
  });

  it("refuses a merge the merge check names under role-page-git", () => {
    vi.mocked(mergesPr).mockReturnValue(true);

    expect(bash("gh pr merge 1")).toMatchObject({ rule: "role-page-git" });
  });

  it("refuses a git line the read check does not allow under role-page-git", () => {
    vi.mocked(readMayRun).mockReturnValue(false);

    expect(bash("git commit -m x")).toMatchObject({ rule: "role-page-git" });
  });

  it("refuses a command that a set environment prefixes under role-page-only", () => {
    vi.mocked(setsEnvironment).mockReturnValue(true);

    expect(bash("GIT_DIR=/x git log")).toMatchObject({
      rule: "role-page-only",
    });
  });

  it("refuses a redirect target the page check rejects under role-page-file", () => {
    vi.mocked(redirectTargets).mockReturnValue(["src/a.ts"]);

    expect(bash("echo x > src/a.ts")).toMatchObject({
      rule: "role-page-file",
    });
  });

  it("lets a redirect to the page's own file through", () => {
    vi.mocked(redirectTargets).mockReturnValue([PAGE]);

    expect(bash(`echo x > ${PAGE}`)).toBeNull();
  });

  it("refuses a line after a cd that leaves the worktree under role-worktree", () => {
    vi.mocked(withSubstitutions).mockReturnValueOnce([["cd", "/etc"], ["ls"]]);

    expect(bash("cd /etc && ls")).toMatchObject({ rule: "role-worktree" });
  });

  it("refuses a command that starts outside the worktree under role-worktree", () => {
    expect(bash("ls", "/tmp/x")).toMatchObject({ rule: "role-worktree" });
  });

  it("reports a cd the worktree check flags under role-worktree", () => {
    vi.mocked(leavesWorktree).mockReturnValue(["cd", "/etc"]);

    expect(bash("cd /etc")).toMatchObject({ rule: "role-worktree" });
  });
});

describe("checkPage: the Bash expansions and wrappers", () => {
  it("refuses a wrapper written as a path, which the expansion would strip, under role-page-only", () => {
    expect(
      bash(
        "/usr/bin/env NODE_OPTIONS=--require=/tmp/x.js node skills/bin/harness.mjs plan active",
      ),
    ).toMatchObject({ rule: "role-page-only" });
  });

  it("refuses a cd whose operand a shell expansion sets, under role-page-only", () => {
    vi.mocked(withSubstitutions).mockReturnValueOnce([
      ["cd", "${X:-/tmp}"],
      ["node", "skills/bin/harness.mjs", "plan", "active"],
    ]);

    expect(
      bash("cd ${X:-/tmp} && node skills/bin/harness.mjs plan active"),
    ).toMatchObject({ rule: "role-page-only" });
  });

  it("refuses a page command with a brace word that hides a second --out, under role-page-only", () => {
    expect(
      bash(
        "node skills/bin/harness.mjs decision page render 3479 .kore/report/decision-page-3479.json --out .kore/report/decision-page-3479.html {--out,src/x.ts}",
      ),
    ).toMatchObject({ rule: "role-page-only" });
  });

  it("returns the unquoted heredoc finding ahead of every other check", () => {
    const hint = block("unquoted-heredoc-tag", "unquoted tag");
    vi.mocked(unquotedReport).mockReturnValue(hint);

    expect(bash("git push")).toBe(hint);
    expect(readMayRun).not.toHaveBeenCalled();
  });
});

describe("checkPage: the file tools", () => {
  it("refuses a Write outside the two report files under role-page-file", () => {
    expect(
      checkPage("Write", { file_path: "src/a.ts" }, { root: ROOT, cwd: ROOT }),
    ).toMatchObject({ rule: "role-page-file" });
  });

  it("lets a Write to the page's JSON file through", () => {
    expect(
      checkPage("Write", { file_path: PAGE }, { root: ROOT, cwd: ROOT }),
    ).toBeNull();
  });

  it("refuses a Write with no path under role-page-file", () => {
    expect(checkPage("Write", {}, { root: ROOT, cwd: ROOT })).toMatchObject({
      rule: "role-page-file",
    });
  });

  it("lets a Read through without a page check", () => {
    expect(
      checkPage(
        "Read",
        { file_path: "docs/index.md" },
        { root: ROOT, cwd: ROOT },
      ),
    ).toBeNull();
  });

  it("lets a tool the page checker does not bound through", () => {
    expect(
      checkPage("Glob", { pattern: "**/*.md" }, { root: ROOT, cwd: ROOT }),
    ).toBeNull();
  });
});
