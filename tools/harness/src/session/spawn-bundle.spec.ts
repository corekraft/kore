import { beforeEach, describe, expect, it } from "vitest";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { FAILED } from "./output.js";
import { bundleGate } from "./spawn-bundle.js";

const STAMP = "abc1234";
const ROOT = "/repo";
const BASE = "fff9999";
const FIX = `Report blocked to your lead with \`harness bundle build --worktree ${ROOT}\`. The lead runs that command from its terminal, then rerun session spawn.`;
const STAMP_OF = () => STAMP;
const GIT_DIFF = ["diff", "--name-only", STAMP, "HEAD", "--", "tools/harness"];
const GIT_DIFF_BASE = [
  "diff",
  "--name-only",
  STAMP,
  BASE,
  "--",
  "tools/harness",
];
const MERGE_BASE = ["merge-base", "HEAD", "origin/main"];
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

function answerBy(
  git: Record<string, ReturnType<typeof GIT_ANSWER>>,
  gh = GH_ANSWER("0\n"),
) {
  deps.runner.run.mockImplementation((command, args) =>
    Promise.resolve(
      command === "git" ? (git[args.join(" ")] ?? GIT_ANSWER("")) : gh,
    ),
  );
}

beforeEach(() => {
  deps = fakeDeps();
  deps.root.mockResolvedValue(ROOT);
});

describe("bundleGate refuses a spawn from a bundle older than the worktree's sources", () => {
  it("refuses with the command that names the fix, and asks origin/main nothing", async () => {
    answer(GIT_ANSWER("tools/harness/src/a.ts\ntools/harness/src/b.ts\n"));

    await expect(bundleGate(deps, STAMP_OF)).resolves.toEqual({
      error: `The harness bundle (built at ${STAMP}) is older than the sources under tools/harness in this worktree: 2 files changed since. ${FIX}`,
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

    await bundleGate(deps, STAMP_OF);

    expect(deps.runner.run).toHaveBeenCalledWith("git", GIT_DIFF, {
      cwd: ROOT,
      env: { PATH: "/usr/bin" },
    });
  });
});

describe("bundleGate compares a Reviewer's bundle with the merge base of the head and main", () => {
  it("accepts a bundle built at the merge base when the head changes tools/harness, so the review runs on main's harness", async () => {
    deps.env = { PATH: "/usr/bin" };
    answerBy({
      [MERGE_BASE.join(" ")]: GIT_ANSWER(`${BASE}\n`),
      [GIT_DIFF_BASE.join(" ")]: GIT_ANSWER(""),
    });

    await expect(
      bundleGate(deps, STAMP_OF, "principles-review"),
    ).resolves.toBeUndefined();
    expect(deps.runner.run).not.toHaveBeenCalledWith("git", GIT_DIFF, {
      cwd: ROOT,
      env: { PATH: "/usr/bin" },
    });
  });

  it("refuses a Reviewer whose bundle is older than the merge base, and names the merge base in the message", async () => {
    answerBy({
      [MERGE_BASE.join(" ")]: GIT_ANSWER(`${BASE}\n`),
      [GIT_DIFF_BASE.join(" ")]: GIT_ANSWER("tools/harness/src/a.ts\n"),
    });

    await expect(
      bundleGate(deps, STAMP_OF, "principles-review"),
    ).resolves.toEqual({
      error: `The harness bundle (built at ${STAMP}) is older than the sources under tools/harness at the merge base of this head and main: 1 file changed since. ${FIX}`,
      code: FAILED,
    });
  });

  it("keeps a writer on the same head on HEAD, so its bundle is refused against HEAD", async () => {
    answerBy({
      [GIT_DIFF.join(" ")]: GIT_ANSWER("tools/harness/src/a.ts\n"),
    });

    await expect(bundleGate(deps, STAMP_OF, "writer")).resolves.toEqual({
      error: `The harness bundle (built at ${STAMP}) is older than the sources under tools/harness in this worktree: 1 file changed since. ${FIX}`,
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "git",
      MERGE_BASE,
      expect.anything(),
    );
  });
});

describe("bundleGate refuses a spawn it cannot compare with the worktree's sources, and names the cause and the fix", () => {
  it("refuses when the worktree's checkout cannot be found, and runs no git or gh", async () => {
    deps.root.mockRejectedValue(new Error("no checkout"));

    await expect(bundleGate(deps, STAMP_OF)).resolves.toEqual({
      error: `Could not find this worktree's checkout, so the harness bundle cannot be compared with its sources. ${FIX}`,
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalled();
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("refuses when the bundle carries no commit stamp, and runs no git or gh", async () => {
    answer(GIT_ANSWER(""));

    await expect(bundleGate(deps, () => undefined)).resolves.toEqual({
      error: `The harness bundle has no commit stamp, so it cannot be compared with this worktree's sources. ${FIX}`,
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalled();
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("refuses when git cannot compare the stamp with HEAD, naming git's reason, and asks origin/main nothing", async () => {
    answer(GIT_ANSWER("", 128, "fatal: bad object abc1234\n"));

    await expect(bundleGate(deps, STAMP_OF)).resolves.toEqual({
      error: `Could not compare the harness bundle (${STAMP}) with this worktree's sources: fatal: bad object abc1234. ${FIX}`,
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "gh",
      expect.anything(),
      expect.anything(),
    );
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("refuses a Reviewer when git finds no merge base with main, naming git's reason", async () => {
    answerBy({
      [MERGE_BASE.join(" ")]: GIT_ANSWER("", 1, "fatal: no merge base\n"),
    });

    await expect(
      bundleGate(deps, STAMP_OF, "principles-review"),
    ).resolves.toEqual({
      error: `Could not compare the harness bundle (${STAMP}) with this worktree's sources: fatal: no merge base. ${FIX}`,
      code: FAILED,
    });
  });
});

describe("bundleGate warns and goes on", () => {
  it("warns with the fix when the bundle is behind origin/main, and spawns", async () => {
    answer(GIT_ANSWER(""), GH_ANSWER("3\n"));

    await expect(bundleGate(deps, STAMP_OF)).resolves.toBeUndefined();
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

    await expect(bundleGate(deps, STAMP_OF)).resolves.toBeUndefined();
    expect(deps.stderr).not.toHaveBeenCalled();
  });
});
