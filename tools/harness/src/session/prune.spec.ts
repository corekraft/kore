import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, CommandContext, Runner } from "../runtime/index.js";
import { mainRoot, nodeLinks } from "../runtime/index.js";
import { terminalsFor } from "./backend.js";
import { classifyWorktrees, type WorktreeVerdict } from "./close-worktree.js";
import { describeFailure } from "./describe-failure.js";
import { FAILED, fail } from "./output.js";
import { prune } from "./prune.js";
import { pruneHelp } from "./prune-help.js";
import { parseWorktreeList, type WorktreeEntry } from "./worktree-list.js";

vi.mock("../runtime/index.js", async (original) => ({
  ...(await original<typeof import("../runtime/index.js")>()),
  mainRoot: vi.fn(),
  nodeLinks: { realpath: vi.fn() },
}));
vi.mock("./backend.js", () => ({ terminalsFor: vi.fn() }));
vi.mock("./close-worktree.js", () => ({ classifyWorktrees: vi.fn() }));
vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "git said no"),
}));
vi.mock("./output.js", async (original) => ({
  ...(await original<typeof import("./output.js")>()),
  fail: vi.fn((_deps, _json, code: number) => code),
}));
vi.mock("./worktree-list.js", () => ({ parseWorktreeList: vi.fn() }));

const MAIN = "/main";
const PORCELAIN = "worktree /main\nbranch refs/heads/main\n";
const LIST = ["worktree", "list", "--porcelain"];
const WORKTREE = "/main/.claude/worktrees/x";
const MAIN_ENTRY: WorktreeEntry = {
  path: MAIN,
  branch: "main",
  detached: false,
  bare: false,
  locked: false,
  prunable: false,
};
const AGENT_ENTRY: WorktreeEntry = {
  path: WORKTREE,
  branch: "x",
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
const TERMINALS = { kind: "terminals" } as unknown as ReturnType<
  typeof terminalsFor
>;

const run = vi.fn<Runner["run"]>();
const out: string[] = [];
const err: string[] = [];
const deps = {
  runner: { run },
  cwd: MAIN,
  stdout: (text: string) => out.push(text),
  stderr: (text: string) => err.push(text),
} as unknown as CliDeps;
const context = (json = false): CommandContext => ({
  json,
  deps,
  options: {},
});

beforeEach(() => {
  out.length = 0;
  err.length = 0;
  vi.resetAllMocks();
  vi.mocked(fail).mockImplementation((_deps, _json, code) => code);
  vi.mocked(mainRoot).mockResolvedValue(MAIN);
  vi.mocked(terminalsFor).mockReturnValue(TERMINALS);
  vi.mocked(describeFailure).mockReturnValue("git said no");
  run.mockResolvedValue({ stdout: PORCELAIN, stderr: "", code: 0 });
  vi.mocked(parseWorktreeList).mockReturnValue([MAIN_ENTRY, AGENT_ENTRY]);
  vi.mocked(classifyWorktrees).mockResolvedValue([KEPT_MAIN, WOULD_REMOVE]);
});

describe("session prune lists the worktrees a prune would remove", () => {
  it("reads git worktree list once, in the main checkout, and parses its output", async () => {
    await prune(context());
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith("git", LIST, { cwd: MAIN });
    expect(parseWorktreeList).toHaveBeenCalledWith(PORCELAIN);
  });

  it("runs no git call that removes a worktree, deletes a branch or prunes the worktree list", async () => {
    await prune(context());
    const commands = run.mock.calls.map(([command, args]) =>
      [command, ...args].join(" "),
    );
    expect(commands.join("\n")).not.toMatch(
      /worktree remove|branch -D|worktree prune/,
    );
  });

  it("hands the classifier the runner, the main checkout, the hc terminals and the node links, and removes nothing", async () => {
    await prune(context());
    expect(terminalsFor).toHaveBeenCalledWith(deps);
    expect(classifyWorktrees).toHaveBeenCalledWith(
      deps.runner,
      [MAIN_ENTRY, AGENT_ENTRY],
      MAIN,
      TERMINALS,
      nodeLinks,
    );
  });

  it("prints each verdict in git's order, a kept reason or a would-remove path, then the count, and exits 0", async () => {
    expect(await prune(context())).toBe(0);
    expect(out.join("")).toBe(
      "kept: /main is the main checkout, which a prune never removes.\n" +
        "would remove /main/.claude/worktrees/x\n" +
        "1 would remove, 1 kept. Nothing was changed.\n",
    );
    expect(err).toStrictEqual([]);
  });

  it("prints a count of zero and exits 0 when no worktree is listed", async () => {
    vi.mocked(parseWorktreeList).mockReturnValue([]);
    vi.mocked(classifyWorktrees).mockResolvedValue([]);
    expect(await prune(context())).toBe(0);
    expect(out.join("")).toBe("0 would remove, 0 kept. Nothing was changed.\n");
  });
});

describe("session prune refuses when it cannot list", () => {
  it("refuses with exit 1 and no git call when no main checkout can be found", async () => {
    vi.mocked(mainRoot).mockResolvedValue(undefined);
    expect(await prune(context())).toBe(FAILED);
    expect(fail).toHaveBeenCalledWith(
      deps,
      false,
      FAILED,
      "Cannot find the main checkout to prune. Run inside the repository or set KORE_ROOT to its root.",
    );
    expect(run).not.toHaveBeenCalled();
    expect(classifyWorktrees).not.toHaveBeenCalled();
  });

  it("refuses with exit 1 and git's reason when git worktree list fails, classifying nothing", async () => {
    run.mockResolvedValue({ stdout: "", stderr: "fatal: boom", code: 128 });
    expect(await prune(context())).toBe(FAILED);
    expect(describeFailure).toHaveBeenCalledWith(
      expect.objectContaining({ code: 128, stderr: "fatal: boom" }),
    );
    expect(fail).toHaveBeenCalledWith(
      deps,
      false,
      FAILED,
      "git worktree list failed: git said no.",
    );
    expect(classifyWorktrees).not.toHaveBeenCalled();
  });
});

describe("the help of session prune", () => {
  it("declares a read-only command that takes no flag and no operand", () => {
    expect(pruneHelp.effects.kind).toBe("read-only");
    expect(pruneHelp.flags).toStrictEqual({});
    expect(pruneHelp.operand).toBeUndefined();
  });

  it("says it writes nothing and removes no worktree or branch", () => {
    expect(pruneHelp.effects.detail).toContain("writes nothing");
    expect(pruneHelp.effects.detail).toContain("removes no worktree or branch");
  });

  it("names its two exits: 0 when the listing prints, 1 when the checkout or git cannot be read", () => {
    expect(pruneHelp.exits.map((exit) => exit.code)).toStrictEqual([0, 1]);
  });
});
