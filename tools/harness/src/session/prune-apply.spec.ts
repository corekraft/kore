import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, CommandContext, Runner } from "../runtime/index.js";
import { mainRoot } from "../runtime/index.js";
import { FakeTerminals } from "../terminal/index.js";
import { terminalsFor } from "./backend.js";
import { recordPrunedWorktree } from "./close-hc-command.js";
import {
  classifyWorktrees,
  removeMergedWorktree,
  type Removal,
  type WorktreeVerdict,
} from "./close-worktree.js";
import { fail } from "./output.js";
import { prune } from "./prune.js";
import { parseWorktreeList, type WorktreeEntry } from "./worktree-list.js";

vi.mock("../runtime/index.js", async (original) => ({
  ...(await original<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
  nodeLinks: { realpath: vi.fn() },
}));
vi.mock("./backend.js", () => ({ terminalsFor: vi.fn() }));
vi.mock("./close-hc-command.js", () => ({ recordPrunedWorktree: vi.fn() }));
vi.mock("./close-worktree.js", () => ({
  classifyWorktrees: vi.fn(),
  removeMergedWorktree: vi.fn(),
}));
vi.mock("./output.js", async (original) => ({
  ...(await original<typeof import("./output.js")>()),
  fail: vi.fn((_deps, _json, code: number) => code),
}));
vi.mock("./worktree-list.js", () => ({ parseWorktreeList: vi.fn() }));

const MAIN = "/main";
const LIST = ["worktree", "list", "--porcelain"];
const PORCELAIN = "worktree /main\nbranch refs/heads/main\n";
const RERUN = "harness session prune --apply";
const MAIN_ENTRY: WorktreeEntry = {
  path: MAIN,
  branch: "main",
  detached: false,
  bare: false,
  locked: false,
  prunable: false,
};
const FIRST: WorktreeEntry = {
  path: "/main/.claude/worktrees/first",
  branch: "first",
  detached: false,
  bare: false,
  locked: false,
  prunable: false,
};
const SECOND: WorktreeEntry = {
  path: "/main/.claude/worktrees/second",
  branch: "second",
  detached: false,
  bare: false,
  locked: false,
  prunable: false,
};
const KEPT_MAIN: WorktreeVerdict = {
  verdict: "kept",
  reason: "/main is the main checkout, which a prune never removes.",
};
const WOULD_REMOVE: WorktreeVerdict = { verdict: "would remove" };
const REMOVED_MESSAGE =
  "Removed worktree /main/.claude/worktrees/first and deleted branch first.";
const REFUSED_REASON =
  "The merge check failed. Kept worktree /main/.claude/worktrees/second and branch second. Finish the pull request. Then rerun `harness session prune --apply`.";
const REMOVED: Removal = { removed: true, message: REMOVED_MESSAGE };
const REFUSED: Removal = { removed: false, reason: REFUSED_REASON };
const TERMINALS = new FakeTerminals();

const run = vi.fn<Runner["run"]>();
const out: string[] = [];
const err: string[] = [];
const deps: CliDeps = {
  runner: { run },
  clock: { now: vi.fn(), sleep: vi.fn() },
  fs: {} as CliDeps["fs"],
  root: vi.fn(),
  ids: { next: vi.fn() },
  env: {},
  cwd: MAIN,
  stdin: vi.fn(),
  stdout: (text: string) => out.push(text),
  stderr: (text: string) => err.push(text),
};
const context = (apply: boolean, json = false): CommandContext => ({
  json,
  deps,
  options: apply ? { apply: true } : {},
});

beforeEach(() => {
  out.length = 0;
  err.length = 0;
  vi.resetAllMocks();
  vi.mocked(fail).mockImplementation((_deps, _json, code) => code);
  vi.mocked(mainRoot).mockResolvedValue(MAIN);
  vi.mocked(terminalsFor).mockReturnValue(TERMINALS);
  run.mockResolvedValue({ stdout: PORCELAIN, stderr: "", code: 0 });
  vi.mocked(parseWorktreeList).mockReturnValue([MAIN_ENTRY, FIRST, SECOND]);
  vi.mocked(classifyWorktrees).mockResolvedValue([
    KEPT_MAIN,
    WOULD_REMOVE,
    WOULD_REMOVE,
  ]);
  vi.mocked(removeMergedWorktree)
    .mockResolvedValueOnce(REMOVED)
    .mockResolvedValueOnce(REFUSED);
  vi.mocked(recordPrunedWorktree).mockResolvedValue(undefined);
});

describe("session prune without --apply removes nothing", () => {
  it("never calls removeMergedWorktree and never records a pruned worktree", async () => {
    expect(await prune(context(false))).toBe(0);
    expect(removeMergedWorktree).not.toHaveBeenCalled();
    expect(recordPrunedWorktree).not.toHaveBeenCalled();
    expect(out.join("")).toContain("Nothing was changed.");
  });
});

describe("session prune --apply removes each would-remove worktree once", () => {
  it("calls removeMergedWorktree once per would-remove candidate, with its path, its branch, the main checkout and the rerun string", async () => {
    await prune(context(true));
    expect(removeMergedWorktree).toHaveBeenCalledTimes(2);
    expect(removeMergedWorktree).toHaveBeenNthCalledWith(
      1,
      deps.runner,
      { path: FIRST.path, branch: FIRST.branch },
      MAIN,
      RERUN,
      expect.any(Function),
    );
    expect(removeMergedWorktree).toHaveBeenNthCalledWith(
      2,
      deps.runner,
      { path: SECOND.path, branch: SECOND.branch },
      MAIN,
      RERUN,
      expect.any(Function),
    );
  });

  it("never passes a kept worktree or the main checkout to removeMergedWorktree", async () => {
    vi.mocked(classifyWorktrees).mockResolvedValue([
      KEPT_MAIN,
      WOULD_REMOVE,
      KEPT_MAIN,
    ]);
    vi.mocked(parseWorktreeList).mockReturnValue([
      MAIN_ENTRY,
      FIRST,
      MAIN_ENTRY,
    ]);
    vi.mocked(removeMergedWorktree).mockReset();
    vi.mocked(removeMergedWorktree).mockResolvedValue(REMOVED);
    await prune(context(true));
    expect(removeMergedWorktree).toHaveBeenCalledTimes(1);
    expect(removeMergedWorktree).toHaveBeenCalledWith(
      deps.runner,
      { path: FIRST.path, branch: FIRST.branch },
      MAIN,
      RERUN,
      expect.any(Function),
    );
  });

  it("hands removeMergedWorktree a recorder that writes worktree.pruned through recordPrunedWorktree", async () => {
    await prune(context(true));
    const record = vi.mocked(removeMergedWorktree).mock.calls[0]?.[4];
    const pruned = { path: FIRST.path, branch: "first", sha: "abc123" };
    await record?.(pruned);
    expect(recordPrunedWorktree).toHaveBeenCalledWith(deps, pruned);
  });

  it("runs no git call of its own, so the only git call is the listing", async () => {
    await prune(context(true));
    expect(run.mock.calls).toStrictEqual([["git", LIST, { cwd: MAIN }]]);
  });
});

describe("session prune --apply prints each removal or refusal with its reason", () => {
  it("prints each candidate's outcome in git's order, the kept reason of a kept entry, then the count, and exits 0", async () => {
    expect(await prune(context(true))).toBe(0);
    expect(out.join("")).toBe(
      "kept: /main is the main checkout, which a prune never removes.\n" +
        `${REMOVED_MESSAGE}\n` +
        `kept: ${REFUSED_REASON}\n` +
        "1 removed, 2 kept.\n",
    );
    expect(err).toStrictEqual([]);
  });

  it("does not print the would-remove listing or Nothing was changed when it applies", async () => {
    await prune(context(true));
    expect(out.join("")).not.toContain("would remove");
    expect(out.join("")).not.toContain("Nothing was changed");
  });
});

describe("session prune --apply --json prints the worktrees and the removals as one object", () => {
  it("prints apply true, each worktree's verdict, and one removal per candidate with its path and its message or reason, and exits 0", async () => {
    expect(await prune(context(true, true))).toBe(0);
    expect(JSON.parse(out.join(""))).toStrictEqual({
      apply: true,
      worktrees: [
        {
          path: MAIN,
          branch: "main",
          verdict: "kept",
          reason: KEPT_MAIN.reason,
        },
        { path: FIRST.path, branch: FIRST.branch, verdict: "would remove" },
        { path: SECOND.path, branch: SECOND.branch, verdict: "would remove" },
      ],
      removals: [
        { path: FIRST.path, removed: true, message: REMOVED_MESSAGE },
        { path: SECOND.path, removed: false, reason: REFUSED_REASON },
      ],
    });
    expect(fail).not.toHaveBeenCalled();
    expect(err).toStrictEqual([]);
  });

  it("lists no removal for a kept entry, so removals holds only the candidates it tried", async () => {
    await prune(context(true, true));
    const printed = JSON.parse(out.join("")) as { removals: unknown[] };
    expect(printed.removals).toHaveLength(2);
    expect(removeMergedWorktree).toHaveBeenCalledTimes(2);
  });

  it("removes nothing and makes no git call beyond the listing when no candidate is would-remove", async () => {
    vi.mocked(classifyWorktrees).mockResolvedValue([
      KEPT_MAIN,
      KEPT_MAIN,
      KEPT_MAIN,
    ]);
    expect(await prune(context(true, true))).toBe(0);
    expect(removeMergedWorktree).not.toHaveBeenCalled();
    expect(recordPrunedWorktree).not.toHaveBeenCalled();
    expect(run.mock.calls).toStrictEqual([["git", LIST, { cwd: MAIN }]]);
    expect(JSON.parse(out.join("")).removals).toStrictEqual([]);
  });
});
