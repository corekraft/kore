// A domain move run against the repository: the charter check, the reads, then the git moves and writes the plan names, all through the injected runner and file system (#2315).
// ADR: 0193

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import { ROOT, fakeFileSystem } from "./adr-support.js";
import { ClassificationError, parseClassification } from "./classification.js";
import { AdrError } from "./layout.js";
import { adrFiles } from "./lookup.js";
import { planMove, type MovePlan } from "./move-plan.js";
import { moveDomain } from "./move.js";

vi.mock("./classification.js", async (original) => ({
  ...(await original<typeof import("./classification.js")>()),
  parseClassification: vi.fn(),
}));
vi.mock("./lookup.js", async (original) => ({
  ...(await original<typeof import("./lookup.js")>()),
  adrFiles: vi.fn(),
}));
vi.mock("./move-plan.js", () => ({ planMove: vi.fn() }));

const parse = vi.mocked(parseClassification);
const files = vi.mocked(adrFiles);
const plan = vi.mocked(planMove);

const LIST = [{ number: "0002", home: "cli", why: "the CLI" }];
const ADRS = [{ path: "docs/decisions/0002-second.md", number: "0002" }];
const PLAN: MovePlan = {
  moves: [
    {
      from: "docs/decisions/0002-second.md",
      to: "docs/domains/cli/decisions/0002-second.md",
    },
  ],
  writes: [
    { path: "docs/decisions/moved.md", text: "moved list" },
    { path: "docs/index.md", text: "new index" },
  ],
};
const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });
const OPTIONS = { dryRun: false, main: "origin/main" };

/** A runner that answers git's charter check and file list, and records every call. */
function fakeRunner(charter: RunResult = ok()) {
  const run = vi.fn<Runner["run"]>((_command, args) => {
    if (args[0] === "cat-file") {
      return Promise.resolve(charter);
    }
    if (args[0] === "ls-files") {
      return Promise.resolve(
        ok("docs/index.md\0docs/decisions/0002-second.md\0"),
      );
    }
    return Promise.resolve(ok());
  });
  return { runner: { run }, run };
}

const tree = () =>
  fakeFileSystem({
    "docs/decisions/classification.yaml": "the list",
    "docs/index.md": "old index",
    "docs/decisions/0002-second.md": "second",
  });

beforeEach(() => {
  parse.mockReturnValue(LIST);
  files.mockResolvedValue(ADRS);
  plan.mockReturnValue(PLAN);
});

describe("moveDomain: reads the tree and plans the move", () => {
  it("checks the charter on main, then plans from the list, the ADR files and every tracked Markdown file", async () => {
    const fs = tree();
    const { runner, run } = fakeRunner();
    await moveDomain({ runner, fs }, ROOT, "cli", { ...OPTIONS, dryRun: true });
    expect(run.mock.calls).toEqual([
      [
        "git",
        ["cat-file", "-e", "origin/main:docs/domains/cli/CHARTER.md"],
        { cwd: ROOT },
      ],
      ["git", ["ls-files", "-z", "--", "*.md"], { cwd: ROOT }],
    ]);
    expect(parse.mock.calls).toEqual([["the list"]]);
    expect(files.mock.calls).toEqual([[fs, ROOT]]);
    expect(plan.mock.calls).toEqual([
      [
        {
          slug: "cli",
          list: LIST,
          adrs: ADRS,
          markdown: [
            { path: "docs/index.md", text: "old index" },
            { path: "docs/decisions/0002-second.md", text: "second" },
          ],
        },
      ],
    ]);
  });

  it("reports what it would do on a dry run and moves and writes nothing", async () => {
    const fs = tree();
    const { runner, run } = fakeRunner();
    expect(
      await moveDomain({ runner, fs }, ROOT, "cli", {
        ...OPTIONS,
        dryRun: true,
      }),
    ).toEqual({
      slug: "cli",
      dryRun: true,
      moves: PLAN.moves,
      writes: ["docs/decisions/moved.md", "docs/index.md"],
    });
    expect(run.mock.calls.map(([, args]) => args[0])).toEqual([
      "cat-file",
      "ls-files",
    ]);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("moveDomain: applies the plan", () => {
  it("runs git mv into the created domain folder, then writes and stages each file at its path after the move", async () => {
    const fs = tree();
    const { runner, run } = fakeRunner();
    expect(await moveDomain({ runner, fs }, ROOT, "cli", OPTIONS)).toEqual({
      slug: "cli",
      dryRun: false,
      moves: PLAN.moves,
      writes: ["docs/decisions/moved.md", "docs/index.md"],
    });
    expect(run.mock.calls.slice(2)).toEqual([
      ["mkdir", ["-p", `${ROOT}/docs/domains/cli/decisions`], { cwd: ROOT }],
      [
        "git",
        [
          "mv",
          "--",
          "docs/decisions/0002-second.md",
          "docs/domains/cli/decisions/0002-second.md",
        ],
        { cwd: ROOT },
      ],
      [
        "git",
        ["add", "--", "docs/decisions/moved.md", "docs/index.md"],
        { cwd: ROOT },
      ],
    ]);
    expect(fs.writeFile.mock.calls).toEqual([
      [`${ROOT}/docs/decisions/moved.md`, "moved list"],
      [`${ROOT}/docs/index.md`, "new index"],
    ]);
  });

  it("names the failed git mv, git's message and how to recover", async () => {
    const fs = tree();
    const { runner, run } = fakeRunner();
    const replies: Record<string, RunResult> = {
      mv: { stdout: "", stderr: "fatal: bad source\n", code: 128 },
      "ls-files": ok("docs/index.md\0"),
    };
    run.mockImplementation((_command, args) =>
      Promise.resolve(replies[args[0] ?? ""] ?? ok()),
    );
    await expect(
      moveDomain({ runner, fs }, ROOT, "cli", OPTIONS),
    ).rejects.toThrow(
      new AdrError(
        "git mv -- docs/decisions/0002-second.md docs/domains/cli/decisions/0002-second.md exited 128: fatal: bad source. Discard the partial move with git restore --staged --worktree -- . (every uncommitted change in this worktree) and git clean -fd -- docs/domains/cli docs/decisions/moved.md, then rerun from fresh main.",
      ),
    );
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("moveDomain: refusals before anything moves", () => {
  it("refuses a domain whose charter is not on main, before reading anything else", async () => {
    const fs = tree();
    const { runner, run } = fakeRunner({
      stdout: "",
      stderr: "fatal: path not in origin/main\n",
      code: 128,
    });
    await expect(
      moveDomain({ runner, fs }, ROOT, "cli", OPTIONS),
    ).rejects.toThrow(
      new AdrError(
        "docs/domains/cli/CHARTER.md is not on origin/main; merge the domain's charter first (ADR 0193), or run git fetch origin main if it has merged, then rerun. Nothing was moved.",
      ),
    );
    expect(run).toHaveBeenCalledTimes(1);
    expect(parse).not.toHaveBeenCalled();
    expect(plan).not.toHaveBeenCalled();
  });

  it("checks the charter on the main ref it is given", async () => {
    const { runner, run } = fakeRunner();
    await moveDomain({ runner, fs: tree() }, ROOT, "cli", {
      dryRun: true,
      main: "main",
    });
    expect(run.mock.calls[0]?.[1]).toEqual([
      "cat-file",
      "-e",
      "main:docs/domains/cli/CHARTER.md",
    ]);
  });

  it("refuses a slug that is not a domain slug, running nothing", async () => {
    const { runner, run } = fakeRunner();
    await expect(
      moveDomain({ runner, fs: tree() }, ROOT, "../cli", OPTIONS),
    ).rejects.toThrow(
      new AdrError(
        '"../cli" is not a domain slug; pass one from docs/domains/context-map.md, such as cli.',
      ),
    );
    expect(run).not.toHaveBeenCalled();
  });
});

describe("moveDomain: read errors", () => {
  it("refuses a missing classification list, naming where to restore it from", async () => {
    const fs = tree();
    fs.readFile.mockRejectedValueOnce(
      Object.assign(new Error("ENOENT"), { code: "ENOENT" }),
    );
    const { runner } = fakeRunner();
    await expect(
      moveDomain({ runner, fs }, ROOT, "cli", OPTIONS),
    ).rejects.toThrow(
      new AdrError(
        "docs/decisions/classification.yaml is missing; restore it from main, then rerun. Nothing was moved.",
      ),
    );
  });

  it("passes on the list's own refusal unchanged and moves nothing", async () => {
    const fs = tree();
    const refusal = new ClassificationError(
      "docs/decisions/classification.yaml: bad entry.",
    );
    parse.mockImplementation(() => {
      throw refusal;
    });
    const { runner, run } = fakeRunner();
    await expect(moveDomain({ runner, fs }, ROOT, "cli", OPTIONS)).rejects.toBe(
      refusal,
    );
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("moveDomain: reading the Markdown files", () => {
  it("skips a tracked Markdown file deleted from the worktree", async () => {
    const fs = fakeFileSystem({
      "docs/decisions/classification.yaml": "the list",
      "docs/index.md": "old index",
    });
    fs.readFile.mockImplementation((path) =>
      path.endsWith("0002-second.md")
        ? Promise.reject(Object.assign(new Error("gone"), { code: "ENOENT" }))
        : Promise.resolve(path.endsWith(".yaml") ? "the list" : "old index"),
    );
    const { runner } = fakeRunner();
    await moveDomain({ runner, fs }, ROOT, "cli", OPTIONS);
    expect(plan.mock.calls[0]?.[0].markdown).toEqual([
      { path: "docs/index.md", text: "old index" },
    ]);
  });

  it("rethrows a read error it does not expect, unchanged", async () => {
    const fs = tree();
    const denied = Object.assign(new Error("denied"), { code: "EACCES" });
    fs.readFile.mockRejectedValue(denied);
    const { runner } = fakeRunner();
    await expect(moveDomain({ runner, fs }, ROOT, "cli", OPTIONS)).rejects.toBe(
      denied,
    );
  });

  it("rethrows a Markdown read error it does not expect, unchanged", async () => {
    const fs = tree();
    const denied = Object.assign(new Error("denied"), { code: "EACCES" });
    fs.readFile.mockResolvedValueOnce("the list").mockRejectedValue(denied);
    const { runner } = fakeRunner();
    await expect(moveDomain({ runner, fs }, ROOT, "cli", OPTIONS)).rejects.toBe(
      denied,
    );
    expect(plan).not.toHaveBeenCalled();
  });

  it("refuses when git cannot list the tracked files", async () => {
    const { runner, run } = fakeRunner();
    run.mockImplementation((_command, args) =>
      Promise.resolve(
        args[0] === "ls-files"
          ? { stdout: "", stderr: "fatal: not a git repository\n", code: 128 }
          : ok(),
      ),
    );
    await expect(
      moveDomain({ runner, fs: tree() }, ROOT, "cli", OPTIONS),
    ).rejects.toThrow(
      new AdrError(
        "git ls-files -z -- *.md exited 128: fatal: not a git repository. Run it from a kore checkout with git on PATH, then rerun.",
      ),
    );
    expect(plan).not.toHaveBeenCalled();
  });
});
