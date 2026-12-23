import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseDiff } from "./diff.js";
import { localApi, withoutGit } from "./local-api.js";
import { hintsOf, withManifestSides, withMode } from "./precheck-pattern.js";
import { assess } from "./verdict.js";
import { patternCheckOf } from "./pattern-check.js";
vi.mock("./diff.js", () => ({ parseDiff: vi.fn() }));
vi.mock("./local-api.js", () => ({
  localApi: vi.fn(),
  withoutGit: () => ({ PATH: "/usr/bin" }),
}));
vi.mock("./precheck-pattern.js", () => ({
  hintsOf: vi.fn(),
  withManifestSides: vi.fn(),
  withMode: vi.fn(),
}));
vi.mock("./verdict.js", () => ({ assess: vi.fn() }));

const CLEAN = withoutGit({});
const BASE = "9914f8400aaa";
const HEAD = "f23464810bbb";
const DIFF = "diff --git a/x b/x\n";
const FILES = [{ path: "x" }];
const HINTS = { flags: [] };
const API = vi.fn();
const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" });
const failed = (code: number, stderr: string) => ({ code, stdout: "", stderr });

function gitRunner(
  revParse: { base: string; head: string } = { base: BASE, head: HEAD },
) {
  return vi.fn((_command: string, args: readonly string[]) => {
    if (args[0] === "rev-parse" && args[1] === "origin/main") {
      return Promise.resolve(ok(`${revParse.base}\n`));
    }
    if (args[0] === "rev-parse" && args[1] === "HEAD") {
      return Promise.resolve(ok(`${revParse.head}\n`));
    }
    return Promise.resolve(ok(DIFF));
  });
}

const input = (
  runner: (command: string, args: readonly string[]) => Promise<unknown>,
  pattern: string,
  upstreamGate?: "audit" | "enforce",
) =>
  ({
    runner: { run: runner },
    env: {},
    root: "/repo",
    repo: "corekraft/kore",
    pattern,
    upstreamGate: upstreamGate ?? "audit",
  }) as Parameters<typeof patternCheckOf>[0];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(localApi).mockReturnValue(API);
  vi.mocked(parseDiff).mockReturnValue(FILES as never);
  vi.mocked(withManifestSides).mockResolvedValue(FILES as never);
  vi.mocked(hintsOf).mockResolvedValue(HINTS);
  vi.mocked(withMode).mockImplementation((hints) => hints);
  vi.mocked(assess).mockReturnValue({
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  });
});

describe("patternCheckOf refuses a diff whose verdict names a mismatch, with the reason the precheck prints", () => {
  it("refuses a feature-flagged diff with no flag that is off, naming the verdict's reason", async () => {
    const reason =
      "feature-flagged, but the diff adds no flag that is off in an environment overlay";
    vi.mocked(assess).mockReturnValue({
      patternMatches: false,
      patternMismatch: reason,
      clusterFacing: false,
      unverified: [],
    });
    expect(
      await patternCheckOf(input(gitRunner(), "feature-flagged")),
    ).toStrictEqual({ status: "fails", reason });
  });

  it("passes a feature-flagged diff the verdict accepts", async () => {
    expect(
      await patternCheckOf(input(gitRunner(), "feature-flagged")),
    ).toStrictEqual({ status: "passes" });
  });
});

describe("patternCheckOf reads the diff from origin/main to HEAD, following renames", () => {
  it("asks git for the three-dot diff with rename detection", async () => {
    const runner = gitRunner();
    await patternCheckOf(input(runner, "feature-flagged"));
    expect(runner).toHaveBeenCalledWith(
      "git",
      ["diff", "--no-color", "--no-ext-diff", "-M", "origin/main...HEAD"],
      { cwd: "/repo", env: CLEAN },
    );
    expect(parseDiff).toHaveBeenCalledWith(DIFF);
  });

  it("checks the diff against the resolved commits, not the branch names", async () => {
    await patternCheckOf(input(gitRunner(), "feature-flagged"));
    expect(hintsOf).toHaveBeenCalledWith(
      "feature-flagged",
      API,
      "corekraft/kore",
      expect.objectContaining({ baseSha: BASE, headSha: HEAD }),
      FILES,
    );
  });

  it("names origin/main and the fetch fix when git cannot resolve it", async () => {
    const runner = vi.fn(() =>
      Promise.resolve(failed(128, "fatal: ambiguous argument 'origin/main'")),
    );
    await expect(
      patternCheckOf(input(runner, "feature-flagged")),
    ).rejects.toThrow(/origin\/main.*Fetch origin\/main, then rerun/);
    expect(assess).not.toHaveBeenCalled();
  });

  it("names HEAD and the checkout fix when HEAD does not resolve", async () => {
    const runner = vi.fn((_command: string, args: readonly string[]) =>
      args[1] === "HEAD"
        ? Promise.resolve(failed(128, "fatal: bad revision 'HEAD'"))
        : gitRunner()(_command, args),
    );
    await expect(
      patternCheckOf(input(runner, "feature-flagged")),
    ).rejects.toThrow(/HEAD.*checkout that has a commit, then rerun/);
  });

  it("names the failed diff and the fetch fix when git cannot write the diff", async () => {
    const runner = vi.fn((_command: string, args: readonly string[]) =>
      args[0] === "diff"
        ? Promise.resolve(failed(1, "fatal: bad object"))
        : gitRunner()(_command, args),
    );
    await expect(
      patternCheckOf(input(runner, "feature-flagged")),
    ).rejects.toThrow(
      /could not write the diff from origin\/main to HEAD.*Fetch origin\/main/,
    );
    expect(assess).not.toHaveBeenCalled();
  });
});

describe("patternCheckOf reads through gh, with the auth fix, when the local checkout cannot answer", () => {
  it("names the gh call and the auth fix when the fallback read fails", async () => {
    const runner = vi.fn((command: string, args: readonly string[]) =>
      command === "gh"
        ? Promise.resolve(failed(1, "no auth"))
        : gitRunner()(command, args),
    );
    await patternCheckOf(input(runner, "feature-flagged"));
    const fallback = vi.mocked(localApi).mock.calls[0]?.[4];
    await expect(
      fallback?.(["api", "repos/corekraft/kore/compare/a...b"]),
    ).rejects.toThrow(/gh api .* failed: no auth\. Check `gh auth status`/);
  });
});

describe("patternCheckOf leaves unchecked a declaration whose verdict needs proof outside git", () => {
  it.each(["no-behaviour-change", "none", "expand-contract", "activation"])(
    "leaves a %s declaration unchecked, reading no diff",
    async (pattern) => {
      const runner = gitRunner();
      expect(await patternCheckOf(input(runner, pattern))).toStrictEqual({
        status: "unchecked",
      });
      expect(runner).not.toHaveBeenCalled();
      expect(assess).not.toHaveBeenCalled();
    },
  );

  it.each(["dark-launched", "branch-by-abstraction"])(
    "decides a %s diff from git alone",
    async (pattern) => {
      expect(await patternCheckOf(input(gitRunner(), pattern))).toStrictEqual({
        status: "passes",
      });
      expect(assess).toHaveBeenCalledWith(pattern, HINTS, FILES);
    },
  );
});

describe("the upstream-gate mode decides a feature-flagged verdict, as in the precheck", () => {
  const PASSING = {
    patternMatches: true,
    clusterFacing: false,
    unverified: [],
  };
  const HELD = {
    patternMatches: false,
    patternMismatch: "feature-flagged, but the upstream gate holds",
    clusterFacing: false,
    unverified: [],
  };

  beforeEach(() => {
    vi.mocked(withMode).mockImplementation((hints, mode, pattern) =>
      pattern === "feature-flagged" ? { ...hints, upstreamMode: mode } : hints,
    );
    vi.mocked(assess).mockImplementation((_pattern, hints) =>
      hints["upstreamMode"] === "enforce" ? PASSING : HELD,
    );
  });

  it("passes a feature-flagged diff whose upstream gate holds once the mode is enforce", async () => {
    expect(
      await patternCheckOf(input(gitRunner(), "feature-flagged", "enforce")),
    ).toStrictEqual({ status: "passes" });
  });

  it("refuses the same diff in audit mode, with the verdict's reason", async () => {
    expect(
      await patternCheckOf(input(gitRunner(), "feature-flagged", "audit")),
    ).toStrictEqual({
      status: "fails",
      reason: "feature-flagged, but the upstream gate holds",
    });
  });
});

describe("patternCheckOf compares the change with the base and head that the command names", () => {
  const onBranch = (branch: string) =>
    vi.fn((_command: string, args: readonly string[]) => {
      if (args[1] === "--abbrev-ref") {
        return Promise.resolve(ok(`${branch}\n`));
      }
      return Promise.resolve(
        ok(args[0] === "rev-parse" ? `${args[1]}-commit\n` : DIFF),
      );
    });

  const named = (
    runner: ReturnType<typeof onBranch>,
    names: { base?: string; head?: string },
  ) => patternCheckOf({ ...input(runner, "feature-flagged"), ...names });

  it.each([
    ["--base main", { base: "main" }, "origin/main", "HEAD"],
    ["a different base", { base: "stack" }, "origin/stack", "HEAD"],
    [
      "the --head of the current branch",
      { head: "mine" },
      "origin/main",
      "HEAD",
    ],
    [
      "the --head of another branch",
      { head: "theirs" },
      "origin/main",
      "origin/theirs",
    ],
  ])("runs on %s", async (_case, names, base, head) => {
    const runner = onBranch("mine");
    expect(await named(runner, names)).toStrictEqual({ status: "passes" });
    expect(runner).toHaveBeenCalledWith(
      "git",
      ["diff", "--no-color", "--no-ext-diff", "-M", `${base}...${head}`],
      { cwd: "/repo", env: CLEAN },
    );
    expect(hintsOf).toHaveBeenCalledWith(
      "feature-flagged",
      API,
      "corekraft/kore",
      expect.objectContaining({
        baseSha: `${base}-commit`,
        headSha: `${head}-commit`,
      }),
      FILES,
    );
  });

  it.each([
    ["base", { base: "gone" }],
    ["head", { head: "gone" }],
  ])(
    "names the fetch fix for a %s that git cannot resolve",
    async (_, names) => {
      const runner = vi.fn((_command: string, args: readonly string[]) =>
        args[1] === "origin/gone"
          ? Promise.resolve(failed(128, "fatal: bad revision"))
          : onBranch("mine")(_command, args),
      );
      await expect(named(runner, names)).rejects.toThrow(
        /origin\/gone.*Fetch origin\/gone, then rerun/,
      );
      expect(assess).not.toHaveBeenCalled();
    },
  );
});
