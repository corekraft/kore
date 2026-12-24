import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, FlagError, readOverlay } from "../flag/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { FAILED } from "./output.js";
import { bundleGate } from "./spawn-bundle.js";

vi.mock("../flag/index.js", async (original) => ({
  ...(await original<typeof import("../flag/index.js")>()),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));

vi.mock("../runtime/index.js", async (original) => ({
  ...(await original<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));

const STAMP = "abc1234";
const ROOT = "/repo";
const MAIN = "/main";
const BASE = "9f8e7d6c5b4a3210";
const STAMP_OF = () => STAMP;
const GIT_DIFF = ["diff", "--name-only", STAMP, "HEAD", "--", "tools/harness"];
const GIT_ANSWER = (stdout: string, code = 0, stderr = "") => ({
  code,
  stdout,
  stderr,
});
const GH_ANSWER = (stdout: string) => ({ code: 0, stdout, stderr: "" });

let deps: FakeDeps;

function answer(git: ReturnType<typeof GIT_ANSWER>, gh = GH_ANSWER("0\n")) {
  deps.runner.run.mockImplementation((command) =>
    Promise.resolve(command === "git" ? git : gh),
  );
}

beforeEach(() => {
  deps = fakeDeps();
  deps.root.mockResolvedValue(ROOT);
  vi.mocked(environments).mockResolvedValue([]);
  vi.mocked(bundleMainRoot).mockResolvedValue(undefined);
});

describe("bundleGate refuses a spawn from a bundle older than the worktree's sources", () => {
  it("refuses with the fix in the message, and asks origin/main nothing", async () => {
    answer(GIT_ANSWER("tools/harness/src/a.ts\ntools/harness/src/b.ts\n"));

    await expect(bundleGate(deps, STAMP_OF, "writer")).resolves.toEqual({
      error: `The harness bundle (built at ${STAMP}) is older than the sources under tools/harness in this worktree: 2 files changed since. Update this worktree, run \`mise run harness-build\`, then rerun session spawn.`,
      code: FAILED,
    });
    expect(deps.runner.run).toHaveBeenCalledWith("git", GIT_DIFF, {
      cwd: ROOT,
      env: {},
    });
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "gh",
      expect.anything(),
      expect.anything(),
    );
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("runs git without an inherited GIT_DIR, so the diff reads this worktree", async () => {
    deps.env = { PATH: "/usr/bin", GIT_DIR: "/elsewhere/.git" };
    answer(GIT_ANSWER("tools/harness/src/a.ts\n"));

    await bundleGate(deps, STAMP_OF, "writer");

    expect(deps.runner.run).toHaveBeenCalledWith("git", GIT_DIFF, {
      cwd: ROOT,
      env: { PATH: "/usr/bin" },
    });
  });
});

describe("bundleGate refuses a spawn it cannot compare with the worktree's sources, and names the cause and the fix", () => {
  it("refuses when the worktree's checkout cannot be found, and runs no git or gh", async () => {
    deps.root.mockRejectedValue(new Error("no checkout"));

    await expect(bundleGate(deps, STAMP_OF, "writer")).resolves.toEqual({
      error:
        "Could not find this worktree's checkout, so the harness bundle cannot be compared with its sources. Update this worktree, then run `mise run harness-build`.",
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalled();
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("refuses when the bundle carries no commit stamp, and runs no git or gh", async () => {
    answer(GIT_ANSWER(""));

    await expect(bundleGate(deps, () => undefined, "writer")).resolves.toEqual({
      error:
        "The harness bundle has no commit stamp, so it cannot be compared with this worktree's sources. Update this worktree, then run `mise run harness-build`.",
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalled();
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("refuses when git cannot compare the stamp with HEAD, naming git's reason, and asks origin/main nothing", async () => {
    answer(GIT_ANSWER("", 128, "fatal: bad object abc1234\n"));

    await expect(bundleGate(deps, STAMP_OF, "writer")).resolves.toEqual({
      error: `Could not compare the harness bundle (${STAMP}) with this worktree's sources: fatal: bad object abc1234. Update this worktree, then run \`mise run harness-build\`.`,
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "gh",
      expect.anything(),
      expect.anything(),
    );
    expect(deps.stderr).not.toHaveBeenCalled();
  });
});

describe("bundleGate warns and goes on", () => {
  it("warns with the fix when the bundle is behind origin/main, and spawns", async () => {
    answer(GIT_ANSWER(""), GH_ANSWER("3\n"));

    await expect(bundleGate(deps, STAMP_OF, "writer")).resolves.toBeUndefined();
    expect(deps.runner.run).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining([
        "api",
        `repos/corekraft/kore/compare/${STAMP}...main`,
      ]),
      { cwd: ROOT },
    );
    expect(deps.stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(
        "warning: The harness bundle (built at abc1234) is behind origin/main: 3 files under tools/harness changed since. Update this worktree to origin/main, run `mise run harness-build`",
      ),
    );
  });
});

describe("bundleGate spawns from a current bundle as before", () => {
  it("returns no refusal and writes nothing when the bundle matches the sources and origin/main", async () => {
    answer(GIT_ANSWER(""), GH_ANSWER("0\n"));

    await expect(bundleGate(deps, STAMP_OF, "writer")).resolves.toBeUndefined();
    expect(deps.stderr).not.toHaveBeenCalled();
  });
});

const MAIN_BEHIND = `The harness bundle (built at ${STAMP}) is older than the sources under tools/harness in this worktree: 1 file changed since. Update this worktree, run \`mise run harness-build\`, then rerun session spawn.`;

describe("with the spawn-bundle-merge-base flag off, the Reviewer's bundle check is as on main", () => {
  it("compares the bundle with HEAD and asks git for no merge base, with main's words", async () => {
    answer(GIT_ANSWER("tools/harness/src/a.ts\n"));

    await expect(
      bundleGate(deps, STAMP_OF, "principles-review"),
    ).resolves.toEqual({ error: MAIN_BEHIND, code: FAILED });
    expect(deps.runner.run).toHaveBeenCalledWith("git", GIT_DIFF, {
      cwd: ROOT,
      env: {},
    });
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "git",
      ["merge-base", "HEAD", "origin/main"],
      expect.anything(),
    );
  });
});

describe("with the spawn-bundle-merge-base flag off, a writer's bundle check is as on main", () => {
  it("compares the bundle with HEAD and asks git for no merge base, with main's words", async () => {
    answer(GIT_ANSWER("tools/harness/src/a.ts\n"));

    await expect(bundleGate(deps, STAMP_OF, "writer")).resolves.toEqual({
      error: MAIN_BEHIND,
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "git",
      ["merge-base", "HEAD", "origin/main"],
      expect.anything(),
    );
  });
});

describe("with the spawn-bundle-merge-base flag on, every role's bundle check compares with the merge base", () => {
  it("gates a writer against the merge base, not HEAD", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({
      environment: "local",
      path: "p",
      text: "",
      features: { "spawn-bundle-merge-base": true },
    });
    deps.runner.run.mockImplementation((command, args) =>
      Promise.resolve(
        command === "git"
          ? GIT_ANSWER(args[0] === "merge-base" ? "9f8e7d6c5b4a3210\n" : "")
          : GH_ANSWER("0\n"),
      ),
    );

    await expect(bundleGate(deps, STAMP_OF, "writer")).resolves.toBeUndefined();
    expect(deps.runner.run).toHaveBeenCalledWith(
      "git",
      ["merge-base", "HEAD", "origin/main"],
      { cwd: ROOT, env: {} },
    );
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "gh",
      expect.anything(),
      expect.anything(),
    );
  });

  it("holds a Reviewer when the main checkout has the flag on, even though the head's overlay has it off", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockImplementation((_fs, root) =>
      Promise.resolve({
        environment: "local",
        path: "p",
        text: "",
        features: root === MAIN ? { "spawn-bundle-merge-base": true } : {},
      }),
    );
    deps.runner.run.mockImplementation((command, args) =>
      Promise.resolve(
        command === "git" ? GIT_ANSWER(gitOutput(args)) : GH_ANSWER("0\n"),
      ),
    );

    await expect(
      bundleGate(deps, STAMP_OF, "principles-review"),
    ).resolves.toEqual({
      error: `The head changes 1 file in the definitions (.claude, .mcp.json) since its merge base ${BASE.slice(0, 12)}. The Reviewer reads its own definition from these paths, so hold this head. Report blocked to your lead.`,
      code: FAILED,
    });
    expect(readOverlay).toHaveBeenCalledWith(deps.fs, MAIN, "local");
    expect(readOverlay).not.toHaveBeenCalledWith(deps.fs, ROOT, "local");
  });
});

describe("bundleGate checks main, with one warning, when the main checkout's overlay cannot be read", () => {
  it("refuses a bundle older than the sources, as main does, after one warning", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(new FlagError("bad overlay"));
    answer(GIT_ANSWER("tools/harness/src/a.ts\n"));

    await expect(bundleGate(deps, STAMP_OF, "writer")).resolves.toEqual({
      error: MAIN_BEHIND,
      code: FAILED,
    });
    expect(deps.stderr).toHaveBeenCalledExactlyOnceWith(
      `warning: ${UNREADABLE}\n`,
    );
  });

  it("passes a bundle that fits the sources, as main does, when the main checkout's overlay cannot be read, with the warning", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockRejectedValue(new FlagError("bad overlay"));
    answer(GIT_ANSWER(""), GH_ANSWER("0\n"));

    await expect(bundleGate(deps, STAMP_OF, "writer")).resolves.toBeUndefined();
    expect(deps.stderr).toHaveBeenCalledExactlyOnceWith(
      `warning: ${UNREADABLE}\n`,
    );
  });
});

const UNREADABLE = `The local overlay of the main checkout cannot be read, so the check of main is used, and spawn-bundle-merge-base is taken as off: bad overlay. Fix ${MAIN}/infra/environments/local/environment.yaml, then rerun session spawn.`;

function gitOutput(args: readonly string[]): string {
  if (args[0] === "merge-base") {
    return `${BASE}\n`;
  }
  if (args[0] === "ls-tree") {
    return "";
  }
  return args.includes(".mcp.json") ? ".claude/skills/review/SKILL.md\n" : "";
}
