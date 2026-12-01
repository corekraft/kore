import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, CommandContext, Runner } from "../runtime/index.js";
import { mainRoot } from "../runtime/index.js";
import { FakeTerminals } from "../terminal/index.js";
import { terminalsFor } from "./backend.js";
import { recordPrunedWorktree } from "./close-hc-command.js";
import {
  classifyWorktrees,
  removeMergedWorktree,
  type WorktreeVerdict,
} from "./close-worktree.js";
import { fail, USAGE_ERROR } from "./output.js";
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
const PORCELAIN = "worktree /main\nbranch refs/heads/main\n";
const LIST = ["worktree", "list", "--porcelain"];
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
const KEPT_SECOND_REASON = `${SECOND.path} has a live hc terminal t-9 at it, so a prune keeps it.`;
const KEPT_SECOND: WorktreeVerdict = {
  verdict: "kept",
  reason: KEPT_SECOND_REASON,
};
const RERUN = "harness session prune second --apply";
const REMOVED_MESSAGE = `Removed worktree ${SECOND.path} and deleted branch second.`;
const TERMINALS = new FakeTerminals();

const run = vi.fn<Runner["run"]>();
const out: string[] = [];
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
  stderr: vi.fn(),
};
const named = (name: string, apply: boolean, json = false): CommandContext => ({
  json,
  deps,
  options: apply ? { apply: true } : {},
  operand: name,
});

/** A classifier stub: the second worktree gets `verdict`, every other entry the main checkout's kept verdict. */
function classifySecond(verdict: WorktreeVerdict) {
  return async (_runner: Runner, entries: readonly WorktreeEntry[]) =>
    entries.map((entry) => (entry.path === SECOND.path ? verdict : KEPT_MAIN));
}

beforeEach(() => {
  out.length = 0;
  vi.resetAllMocks();
  vi.mocked(fail).mockImplementation((_deps, _json, code) => code);
  vi.mocked(mainRoot).mockResolvedValue(MAIN);
  vi.mocked(terminalsFor).mockReturnValue(TERMINALS);
  run.mockResolvedValue({ stdout: PORCELAIN, stderr: "", code: 0 });
  vi.mocked(parseWorktreeList).mockReturnValue([MAIN_ENTRY, FIRST, SECOND]);
  vi.mocked(recordPrunedWorktree).mockResolvedValue(undefined);
  vi.mocked(removeMergedWorktree).mockResolvedValue({
    removed: true,
    message: REMOVED_MESSAGE,
  });
});

describe("session prune with a name removes only that worktree, once", () => {
  it("calls removeMergedWorktree once, for the named worktree only, with a rerun string that names it", async () => {
    vi.mocked(classifyWorktrees).mockImplementation(
      classifySecond(WOULD_REMOVE),
    );
    expect(await prune(named("second", true))).toBe(0);
    expect(removeMergedWorktree).toHaveBeenCalledTimes(1);
    expect(removeMergedWorktree).toHaveBeenCalledWith(
      deps.runner,
      { path: SECOND.path, branch: SECOND.branch },
      MAIN,
      RERUN,
      expect.any(Function),
    );
  });

  it("never calls removeMergedWorktree or records anything without --apply, and lists only the named worktree", async () => {
    vi.mocked(classifyWorktrees).mockImplementation(
      classifySecond(WOULD_REMOVE),
    );
    expect(await prune(named("second", false))).toBe(0);
    expect(removeMergedWorktree).not.toHaveBeenCalled();
    expect(recordPrunedWorktree).not.toHaveBeenCalled();
    expect(out.join("")).toBe(
      `would remove ${SECOND.path}\n1 would remove, 0 kept. Nothing was changed.\n`,
    );
  });

  it("prints the reason of a kept named worktree and removes nothing", async () => {
    vi.mocked(classifyWorktrees).mockImplementation(
      classifySecond(KEPT_SECOND),
    );
    expect(await prune(named("second", true))).toBe(0);
    expect(removeMergedWorktree).not.toHaveBeenCalled();
    expect(out.join("")).toBe(
      `kept: ${KEPT_SECOND_REASON}\n0 removed, 1 kept.\n`,
    );
  });

  it("refuses a name with no worktree under the folder, naming it, and touches no worktree", async () => {
    vi.mocked(classifyWorktrees).mockImplementation(
      classifySecond(WOULD_REMOVE),
    );
    expect(await prune(named("nope", true))).toBe(USAGE_ERROR);
    expect(fail).toHaveBeenCalledWith(
      deps,
      false,
      USAGE_ERROR,
      expect.stringContaining("nope"),
    );
    expect(removeMergedWorktree).not.toHaveBeenCalled();
    expect(recordPrunedWorktree).not.toHaveBeenCalled();
  });

  it("with --json prints the named worktree's verdict and its one removal, and no other worktree", async () => {
    vi.mocked(classifyWorktrees).mockImplementation(
      classifySecond(WOULD_REMOVE),
    );
    expect(await prune(named("second", true, true))).toBe(0);
    expect(JSON.parse(out.join(""))).toStrictEqual({
      apply: true,
      worktrees: [
        { path: SECOND.path, branch: SECOND.branch, verdict: "would remove" },
      ],
      removals: [
        { path: SECOND.path, removed: true, message: REMOVED_MESSAGE },
      ],
    });
    expect(run.mock.calls).toStrictEqual([["git", LIST, { cwd: MAIN }]]);
  });
});
