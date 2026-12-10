import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseDiff } from "./diff.js";
import { localApi } from "./local-api.js";
import { hintsOf, withManifestSides, withMode } from "./precheck-pattern.js";
import { assess } from "./verdict.js";
import { patternCheckOf } from "./pattern-check.js";

vi.mock("./diff.js", () => ({ parseDiff: vi.fn() }));
vi.mock("./local-api.js", () => ({ localApi: vi.fn() }));
vi.mock("./precheck-pattern.js", () => ({
  hintsOf: vi.fn(),
  withManifestSides: vi.fn(),
  withMode: vi.fn(),
}));
vi.mock("./verdict.js", () => ({ assess: vi.fn() }));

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
  runner: ReturnType<typeof gitRunner>,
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
      { cwd: "/repo" },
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

describe("patternCheckOf applies the upstream-gate mode to a feature-flagged diff only", () => {
  it("applies the mode it was given to a feature-flagged diff", async () => {
    await patternCheckOf(input(gitRunner(), "feature-flagged", "enforce"));
    expect(withMode).toHaveBeenCalledWith(HINTS, "enforce", "feature-flagged");
  });

  it("leaves a dark-launched diff's hints unchanged by the mode", async () => {
    await patternCheckOf(input(gitRunner(), "dark-launched", "enforce"));
    expect(withMode).toHaveBeenCalledWith(HINTS, "enforce", "dark-launched");
    expect(assess).toHaveBeenCalledWith("dark-launched", HINTS, FILES);
  });
});
