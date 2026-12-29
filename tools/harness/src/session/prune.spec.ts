import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CliDeps,
  CommandContext,
  FileSystem,
  Runner,
} from "../runtime/index.js";
import { mainRoot, nodeLinks } from "../runtime/index.js";
import { FakeTerminals } from "../terminal/index.js";
import { terminalsFor } from "./backend.js";
import { classifyWorktrees, type WorktreeVerdict } from "./close-worktree.js";
import { describeFailure } from "./describe-failure.js";
import { FAILED, fail } from "./output.js";
import { prune } from "./prune.js";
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
const TERMINALS = new FakeTerminals();
const FILE_SYSTEM: FileSystem = {
  readFile: vi.fn(),
  readLines: vi.fn(),
  writeFile: vi.fn(),
  createFile: vi.fn(),
  appendFile: vi.fn(),
  exists: vi.fn(),
  readdir: vi.fn(),
  remove: vi.fn(),
  readlink: vi.fn(),
  mtimeMs: vi.fn(),
  isDirectory: vi.fn(),
  readHead: vi.fn(),
  readFrom: vi.fn(),
  hasGlobMatch: vi.fn(),
};

const run = vi.fn<Runner["run"]>();
const out: string[] = [];
const err: string[] = [];
const deps: CliDeps = {
  runner: { run },
  clock: { now: vi.fn(), sleep: vi.fn() },
  fs: FILE_SYSTEM,
  root: vi.fn(),
  ids: { next: vi.fn() },
  env: {},
  cwd: MAIN,
  stdin: vi.fn(),
  stdout: (text: string) => out.push(text),
  stderr: (text: string) => err.push(text),
};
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
    expect(run.mock.calls).toStrictEqual([["git", LIST, { cwd: MAIN }]]);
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

describe("session prune prints its listing as --json", () => {
  it("with --json, prints one object with apply false, each worktree's verdict and an empty removals list, and exits 0", async () => {
    expect(await prune(context(true))).toBe(0);
    expect(JSON.parse(out.join(""))).toStrictEqual({
      apply: false,
      worktrees: [
        {
          path: MAIN,
          branch: "main",
          verdict: "kept",
          reason: "/main is the main checkout, which a prune never removes.",
        },
        { path: WORKTREE, branch: "x", verdict: "would remove" },
      ],
      removals: [],
    });
    expect(err).toStrictEqual([]);
  });

  it("with --json, leaves out the branch of a detached worktree and the reason of one it would remove", async () => {
    const DETACHED: WorktreeEntry = {
      path: WORKTREE,
      detached: true,
      bare: false,
      locked: false,
      prunable: false,
    };
    vi.mocked(parseWorktreeList).mockReturnValue([DETACHED]);
    vi.mocked(classifyWorktrees).mockResolvedValue([WOULD_REMOVE]);
    expect(await prune(context(true))).toBe(0);
    expect(JSON.parse(out.join(""))).toStrictEqual({
      apply: false,
      worktrees: [{ path: WORKTREE, verdict: "would remove" }],
      removals: [],
    });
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
      `git worktree list failed: git said no. Run \`git worktree list --porcelain\` in ${MAIN} to see the cause, then rerun \`harness session prune\`.`,
    );
    expect(classifyWorktrees).not.toHaveBeenCalled();
  });
});

describe("session prune refuses when no worktree could be checked for a live hc terminal", () => {
  const CANNOT_LIST =
    "could not list the hc terminals: hc --version exited with code 127. Fix hc (for example with `hc --version`).";
  const UNCHECKED_WORKTREE: WorktreeVerdict = {
    verdict: "unchecked",
    reason: `${WORKTREE} cannot be checked for a live hc terminal: ${CANNOT_LIST}`,
  };
  const refusalWith = (rerun: string) =>
    `No worktree could be checked for a live hc terminal, so nothing was pruned. ${UNCHECKED_WORKTREE.reason} Then rerun \`${rerun}\`.`;
  const REFUSAL = refusalWith("harness session prune --require-check");
  const APPLY_REFUSAL = refusalWith(
    "harness session prune --apply --require-check",
  );
  const REQUIRED = { "require-check": true };

  beforeEach(() => {
    vi.mocked(classifyWorktrees).mockResolvedValue([
      KEPT_MAIN,
      UNCHECKED_WORKTREE,
    ]);
  });

  it("refuses with exit 1 when --require-check is given, names the hc failure and the rerun, and prints no verdict", async () => {
    expect(await prune({ json: false, deps, options: REQUIRED })).toBe(FAILED);
    expect(fail).toHaveBeenCalledWith(deps, false, FAILED, REFUSAL);
    expect(out).toStrictEqual([]);
  });

  it("refuses the same way with --apply, removing no worktree and deleting no branch", async () => {
    expect(
      await prune({
        json: false,
        deps,
        options: { apply: true, ...REQUIRED },
      }),
    ).toBe(FAILED);
    expect(fail).toHaveBeenCalledWith(deps, false, FAILED, APPLY_REFUSAL);
    const commands = run.mock.calls.map(([command, args]) =>
      [command, ...args].join(" "),
    );
    expect(commands.join("\n")).not.toMatch(/worktree remove|branch -D/);
  });

  it("refuses with --json as an error object on stderr, and prints no worktree list", async () => {
    expect(await prune({ json: true, deps, options: REQUIRED })).toBe(FAILED);
    expect(fail).toHaveBeenCalledWith(deps, true, FAILED, REFUSAL);
    expect(out).toStrictEqual([]);
  });

  it("names the worktree in the rerun when one is given by name", async () => {
    vi.mocked(classifyWorktrees).mockResolvedValue([UNCHECKED_WORKTREE]);
    expect(
      await prune({ json: false, deps, options: REQUIRED, operand: "x" }),
    ).toBe(FAILED);
    expect(fail).toHaveBeenCalledWith(
      deps,
      false,
      FAILED,
      refusalWith("harness session prune x --require-check"),
    );
  });

  it("keeps the unchecked worktree with its reason and exits 0 without --require-check, as the prune did before the option", async () => {
    expect(await prune(context())).toBe(0);
    expect(fail).not.toHaveBeenCalled();
    expect(out.join("")).toBe(
      `kept: ${KEPT_MAIN.reason}\n` +
        `kept: ${UNCHECKED_WORKTREE.reason}\n` +
        "0 would remove, 2 kept. Nothing was changed.\n",
    );
  });
});

describe("session prune keeps exit 0 when it checked some worktrees and kept them", () => {
  it("lists the verdicts and exits 0 when a worktree was checked for a live terminal and kept", async () => {
    vi.mocked(classifyWorktrees).mockResolvedValue([
      KEPT_MAIN,
      {
        verdict: "kept",
        reason: `${WORKTREE} has a live hc terminal t1 at it, so a prune keeps it.`,
      },
    ]);
    expect(await prune(context())).toBe(0);
    expect(fail).not.toHaveBeenCalled();
    expect(out.join("")).toContain(
      `kept: ${WORKTREE} has a live hc terminal t1 at it, so a prune keeps it.`,
    );
  });
});
