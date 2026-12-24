import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportShell, unquotedReport } from "./guard-role-allow.js";
import { judgingSegment, mergingSegment } from "./guard-role-merging.js";
import { withoutDataHeredocs } from "./guard-role-heredoc.js";
import {
  isScriptWord,
  pathsIn,
  withoutAssignments,
  withoutSedScript,
} from "./guard-role-reach.js";
import { harnessAllowed, writes } from "./guard-role-writes.js";
import { commandOf, splitSegments } from "./guard-shell.js";
import {
  checkDeliveryBash,
  reachableFolders,
  runsInline,
} from "./guard-role-delivery.js";
import { isAbsolute, relative, resolve } from "node:path";
import { block } from "./guard-verdict.js";
import { REPORTING_ROLES } from "./guard-roles.js";

vi.mock("node:path");
vi.mock("./guard-role-allow.js");
vi.mock("./guard-role-merging.js");
vi.mock("./guard-role-reach.js");
vi.mock("./guard-role-heredoc.js");
vi.mock("./guard-role-writes.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./guard-role-writes.js")>()),
  harnessAllowed: vi.fn(),
  writes: vi.fn(),
}));
vi.mock("./guard-shell.js");
vi.mock("./guard-verdict.js");

const ROOT = "/repo";
const HARNESS_PATH = "skills/bin/harness.mjs";

const hit = (rule: string, message: string) => ({
  action: "block" as const,
  rule,
  message,
});

const splitWords = (command: string) =>
  command.split(" && ").map((s) => s.split(" "));
const words = (tokens: readonly string[]) => ({
  name: tokens[0] ?? "",
  args: tokens.slice(1),
});

const join = (root: string, path: string) =>
  path.startsWith("/") ? path : `${root}/${path}`;

function relativeTo(from: string, to: string): string {
  if (to === from) {
    return "";
  }
  return to.startsWith(`${from}/`) ? to.slice(from.length + 1) : "../outside";
}

const bash = (role: string, command: string) =>
  checkDeliveryBash(role, REPORTING_ROLES.includes(role), command, ROOT);

const listed = (role: string, command: string): readonly string[] => {
  vi.mocked(unquotedReport).mockClear();
  bash(role, command);
  return vi.mocked(unquotedReport).mock.calls[0]?.[1] ?? [];
};

beforeEach(() => {
  vi.mocked(splitSegments).mockImplementation(splitWords);
  vi.mocked(commandOf).mockImplementation(words);
  vi.mocked(resolve).mockImplementation(join);
  vi.mocked(isAbsolute).mockImplementation((path) => path.startsWith("/"));
  vi.mocked(relative).mockImplementation(relativeTo);
  vi.mocked(mergingSegment).mockReturnValue(undefined);
  vi.mocked(withoutDataHeredocs).mockImplementation((command) => command);
  vi.mocked(withoutAssignments).mockImplementation((tokens) => [...tokens]);
  vi.mocked(withoutSedScript).mockImplementation((args) => [...args]);
  vi.mocked(isScriptWord).mockReturnValue(false);
  vi.mocked(pathsIn).mockImplementation((word) =>
    word.startsWith("/") || word.startsWith("..") ? [word] : [],
  );
  vi.mocked(judgingSegment).mockReturnValue(undefined);
  vi.mocked(harnessAllowed).mockReturnValue(true);
  vi.mocked(writes).mockReturnValue(false);
  vi.mocked(unquotedReport).mockReturnValue(undefined);
  vi.mocked(block).mockImplementation(hit);
  vi.mocked(reportShell).mockImplementation((command) => command);
});

describe("runsInline: an interpreter given code, or an editor told to edit in place", () => {
  it.each([
    ["node -e", ["node", "-e", "x"]],
    ["python3 -c", ["python3", "-c", "x"]],
    ["perl -pi", ["perl", "-pi", "x"]],
    ["ruby -e", ["ruby", "-e", "x"]],
    ["awk -i inplace", ["awk", "-i", "inplace", "x"]],
  ])("is true for %s", (_name, segment) => {
    expect(runsInline(segment)).toBe(true);
  });

  it("is false for a script file run as a script", () => {
    expect(runsInline(["node", "build.mjs"])).toBe(false);
  });
});

describe("checkDeliveryBash: the merge and push routes every role refuses", () => {
  it("blocks the segment the merging check names, for the writer and every reporting role", () => {
    vi.mocked(mergingSegment).mockReturnValue(["gh", "pr", "merge", "1"]);

    for (const role of ["writer", "judge"]) {
      expect(bash(role, "gh pr merge 1")).toMatchObject({
        rule: "role-no-merge",
      });
    }
    expect(mergingSegment).toHaveBeenCalledWith("gh pr merge 1", ROOT);
  });

  it("asks the merging check about the whole command, command substitutions included", () => {
    bash("judge", "echo $(gh pr merge 1)");

    expect(mergingSegment).toHaveBeenCalledWith("echo $(gh pr merge 1)", ROOT);
  });

  it("blocks a judge command by anyone but the judge", () => {
    vi.mocked(judgingSegment).mockReturnValue(["node", "judge"]);

    expect(
      bash("writer", "node skills/bin/harness.mjs judge merge 1"),
    ).toMatchObject({
      rule: "role-no-merge",
    });
    expect(
      bash("judge", "node skills/bin/harness.mjs judge merge 1"),
    ).toBeNull();
  });
});

describe("checkDeliveryBash: the judge's shell takes the writer's checks (#2859)", () => {
  it("does not refuse a harness command the judge's list does not name", () => {
    vi.mocked(harnessAllowed).mockReturnValue(false);

    expect(bash("judge", `node ${HARNESS_PATH} idea new x`)).toBeNull();
  });

  it("allows a judge's write to scratch space in tmp, and refuses one that leaves the worktree", () => {
    vi.mocked(writes).mockReturnValue(true);

    expect(bash("judge", "echo x > /tmp/f")).toBeNull();
    expect(bash("judge", "echo x > ../f")).toMatchObject({
      rule: "role-worktree",
    });
  });

  it("refuses a judge's cd or git -C that leaves the worktree, as it refuses a writer's", () => {
    expect(bash("judge", "cd /etc")).toMatchObject({ rule: "role-worktree" });
    expect(bash("judge", "git -C /other status")).toMatchObject({
      rule: "role-worktree",
    });
  });

  it("allows a judge's write inside its worktree", () => {
    vi.mocked(writes).mockReturnValue(true);

    expect(bash("judge", "tee docs/a.md")).toBeNull();
  });

  it("lets the judge's shell run a command substitution that is not a merge", () => {
    expect(bash("judge", "echo $(ls)")).toBeNull();
  });

  it("lets the judge's shell set an environment variable and run a wrapping command", () => {
    expect(bash("judge", "KORE_ROOT=/x cat f")).toBeNull();
    expect(bash("judge", "xargs cat")).toBeNull();
  });

  it("allows a read the judge runs, and returns no finding", () => {
    expect(bash("judge", "git log -n 3")).toBeNull();
  });

  it("lists `judge diff` in the judge's report-hint list", () => {
    expect(listed("judge", `node ${HARNESS_PATH} judge diff 1`)).toContain(
      "judge diff",
    );
  });
});

describe("checkDeliveryBash: the commands the judge's report-hint list leaves out", () => {
  it("does not list `orchestrate tick`, `retro record` or `retro due` in the judge's report-hint list, since the tool runs from the person's session", () => {
    for (const command of [
      "orchestrate tick --idea 1 --loop",
      "retro record --reason count",
      "retro due --json",
    ]) {
      const name = command.split(" --")[0] ?? command;
      expect(listed("judge", `node ${HARNESS_PATH} ${command}`)).not.toContain(
        name,
      );
    }
  });
});

describe("checkDeliveryBash: a writer's shell and the worktree", () => {
  it("refuses a cd or git -C that leaves the worktree", () => {
    expect(bash("writer", "cd /etc")).toMatchObject({ rule: "role-worktree" });
    expect(bash("writer", "git -C /other status")).toMatchObject({
      rule: "role-worktree",
    });
  });

  it("refuses a write to an absolute path outside the worktree", () => {
    vi.mocked(writes).mockReturnValue(true);

    expect(bash("writer", "tee /etc/hosts")).toMatchObject({
      rule: "role-worktree",
    });
  });

  it("allows a write inside the worktree or to scratch space in tmp", () => {
    vi.mocked(writes).mockReturnValue(true);

    expect(bash("writer", "tee docs/a.md")).toBeNull();
    expect(bash("writer", "tee /tmp/x")).toBeNull();
  });

  it("ignores a path inside a word with whitespace, such as a commit message", () => {
    vi.mocked(writes).mockReturnValue(true);
    const message = ["git", "commit", "-m", "see /etc/x"];
    vi.mocked(splitSegments).mockReturnValue([message]);

    expect(bash("writer", "git commit")).toBeNull();
  });
});

const cdTo = (
  dir: string,
  flags: { andFollows?: boolean; scoped?: boolean } = {},
) => ({ words: ["cd", dir], open: [false, false], ...flags });
const cmd = (...parts: string[]) => ({
  words: parts,
  open: parts.map(() => false),
});

describe("reachableFolders: the folders each segment of a command can run in", () => {
  it("runs a command that && joins to a cd only in the folder the cd leaves", () => {
    expect(
      reachableFolders(ROOT, [cdTo("tools", { andFollows: true }), cmd("ls")]),
    ).toEqual([[`${ROOT}/tools`], [`${ROOT}/tools`]]);
  });

  it("keeps the start folder for a command that ; or | follows a cd, since the cd may not run", () => {
    expect(reachableFolders(ROOT, [cdTo("tools"), cmd("ls")])).toEqual([
      [`${ROOT}/tools`],
      [ROOT, `${ROOT}/tools`],
    ]);
  });

  it("chains each && cd, so a command after two of them runs in the innermost folder", () => {
    expect(
      reachableFolders(ROOT, [
        cdTo("a", { andFollows: true }),
        cdTo("b", { andFollows: true }),
        cmd("ls"),
      ]),
    ).toEqual([[`${ROOT}/a`], [`${ROOT}/a/b`], [`${ROOT}/a/b`]]);
  });

  it("moves no folder of the command for a cd inside a script, subshell or substitution", () => {
    expect(
      reachableFolders(ROOT, [cdTo("tools", { scoped: true }), cmd("ls")]),
    ).toEqual([[ROOT, `${ROOT}/tools`], [ROOT]]);
  });

  it("judges a command after a && chain in the folder of the chain and in the folder before it", () => {
    expect(
      reachableFolders(ROOT, [
        cdTo("a", { andFollows: true }),
        cmd("run1"),
        cmd("run2"),
      ]),
    ).toEqual([[`${ROOT}/a`], [`${ROOT}/a`], [ROOT, `${ROOT}/a`]]);
  });

  it("judges a command after a && chain in each folder the chain can stop in", () => {
    expect(
      reachableFolders(ROOT, [
        cdTo("a", { andFollows: true }),
        cdTo("b"),
        cmd("ls"),
      ]),
    ).toEqual([
      [`${ROOT}/a`],
      [`${ROOT}/a/b`],
      [ROOT, `${ROOT}/a`, `${ROOT}/a/b`],
    ]);
  });
});

describe("reachableFolders: a folder the guard cannot read, or too many folders", () => {
  it.each([
    ["a cd with no folder", ["cd"]],
    ["cd -", ["cd", "-"]],
    ["a cd with an option before its folder", ["cd", "-P", "tools"]],
    ["a cd with -- before its folder", ["cd", "--", "tools"]],
    ["pushd", ["pushd", "tools"]],
    ["popd", ["popd"]],
  ])(
    "refuses a command with %s, whose folder the guard does not read",
    (_label, parts) => {
      expect(
        reachableFolders(ROOT, [cmd(...parts), cmd("ls")]),
      ).toBeUndefined();
    },
  );

  it("refuses a cd whose folder has an expansion, which the guard does not read", () => {
    expect(
      reachableFolders(ROOT, [
        { words: ["cd", "$HOME"], open: [false, true] },
        cmd("ls"),
      ]),
    ).toBeUndefined();
  });

  it("gives up with no list when the folders grow past the limit", () => {
    const many = ["a", "b", "c", "d", "e", "f"].map((dir) => cdTo(dir));

    expect(reachableFolders(ROOT, many)).toBeUndefined();
  });
});
