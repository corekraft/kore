import { beforeEach, describe, expect, it } from "vitest";
import { fakeDeps, type FakeDeps } from "./deps-support.js";
import { FAILED } from "./output.js";
import { bundleGate } from "./spawn-bundle.js";

const STAMP = "abc1234";
const ROOT = "/repo";
const BASE = "9f8e7d6c5b4a3210";
const BASE_SHORT = "9f8e7d6c5b4a";
const REVIEWER = "principles-review";
const WRITER = "writer";
const STAMP_OF = () => STAMP;
const LEAD = `The lead of the product runs \`harness bundle build --worktree ${ROOT}\` from its own terminal, then reruns session spawn. A writer reports blocked to its lead with that line.`;
const GIT_ANSWER = (stdout: string, code = 0, stderr = "") => ({
  code,
  stdout,
  stderr,
});
type GitAnswer = ReturnType<typeof GIT_ANSWER>;
const GH_ANSWER = (stdout: string) => ({ code: 0, stdout, stderr: "" });
const MERGE_BASE = "merge-base HEAD origin/main";
const STAMP_TO_HEAD = `diff --name-only ${STAMP} HEAD -- tools/harness`;
const STAMP_TO_BASE = `diff --name-only ${STAMP} ${BASE} -- tools/harness`;
const CLAUDE_SINCE_BASE = `diff --name-only ${BASE} HEAD -- .claude`;

let deps: FakeDeps;

function answer(git: GitAnswer, gh = GH_ANSWER("0\n")) {
  deps.runner.run.mockImplementation((command) =>
    Promise.resolve(command === "git" ? git : gh),
  );
}

function gitAnswers(answers: Readonly<Record<string, GitAnswer>>) {
  deps.runner.run.mockImplementation((command, args) =>
    Promise.resolve(
      command === "git"
        ? (answers[args.join(" ")] ?? GIT_ANSWER(""))
        : GH_ANSWER("0\n"),
    ),
  );
}

beforeEach(() => {
  deps = fakeDeps();
  deps.root.mockResolvedValue(ROOT);
});

describe("bundleGate refuses a spawn from a bundle older than the worktree's sources", () => {
  it("refuses with the lead's bundle build line, and asks origin/main nothing", async () => {
    answer(GIT_ANSWER("tools/harness/src/a.ts\ntools/harness/src/b.ts\n"));

    await expect(bundleGate(deps, STAMP_OF, WRITER)).resolves.toEqual({
      error: `The harness bundle (built at ${STAMP}) is older than the sources under tools/harness at this worktree: 2 files changed since. ${LEAD}`,
      code: FAILED,
    });
    expect(deps.runner.run).toHaveBeenCalledWith(
      "git",
      ["diff", "--name-only", STAMP, "HEAD", "--", "tools/harness"],
      { cwd: ROOT, env: {} },
    );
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

    await bundleGate(deps, STAMP_OF, WRITER);

    expect(deps.runner.run).toHaveBeenCalledWith(
      "git",
      ["diff", "--name-only", STAMP, "HEAD", "--", "tools/harness"],
      { cwd: ROOT, env: { PATH: "/usr/bin" } },
    );
  });
});

describe("bundleGate refuses a spawn it cannot compare with the worktree's sources, and names the cause and the lead's line", () => {
  it("refuses when the worktree's checkout cannot be found, names the path as a placeholder, and runs no git or gh", async () => {
    deps.root.mockRejectedValue(new Error("no checkout"));

    await expect(bundleGate(deps, STAMP_OF, WRITER)).resolves.toEqual({
      error:
        "Could not find this worktree's checkout, so the harness bundle cannot be compared with its sources. The lead of the product runs `harness bundle build --worktree <path>` from its own terminal, then reruns session spawn. A writer reports blocked to its lead with that line.",
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalled();
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("refuses when the bundle carries no commit stamp, and runs no git or gh", async () => {
    answer(GIT_ANSWER(""));

    await expect(bundleGate(deps, () => undefined, WRITER)).resolves.toEqual({
      error: `The harness bundle has no commit stamp, so it cannot be compared with this worktree's sources. ${LEAD}`,
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalled();
    expect(deps.stderr).not.toHaveBeenCalled();
  });

  it("refuses when git cannot compare the stamp with HEAD, naming git's reason, and asks origin/main nothing", async () => {
    answer(GIT_ANSWER("", 128, "fatal: bad object abc1234\n"));

    await expect(bundleGate(deps, STAMP_OF, WRITER)).resolves.toEqual({
      error: `Could not compare the harness bundle (${STAMP}) with the sources under tools/harness at this worktree: fatal: bad object abc1234. ${LEAD}`,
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

    await expect(bundleGate(deps, STAMP_OF, WRITER)).resolves.toBeUndefined();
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

    await expect(bundleGate(deps, STAMP_OF, WRITER)).resolves.toBeUndefined();
    expect(deps.stderr).not.toHaveBeenCalled();
  });
});

describe("bundleGate compares the Reviewer's bundle with the merge base of the head and origin/main", () => {
  it("spawns a Reviewer of a head that changes tools/harness, from the bundle of the merge base", async () => {
    gitAnswers({
      [MERGE_BASE]: GIT_ANSWER(`${BASE}\n`),
      [STAMP_TO_HEAD]: GIT_ANSWER("tools/harness/src/judge/a.ts\n"),
      [STAMP_TO_BASE]: GIT_ANSWER(""),
      [CLAUDE_SINCE_BASE]: GIT_ANSWER(""),
    });

    await expect(bundleGate(deps, STAMP_OF, REVIEWER)).resolves.toBeUndefined();
    expect(deps.runner.run).toHaveBeenCalledWith(
      "git",
      ["diff", "--name-only", STAMP, BASE, "--", "tools/harness"],
      { cwd: ROOT, env: {} },
    );
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "git",
      ["diff", "--name-only", STAMP, "HEAD", "--", "tools/harness"],
      expect.anything(),
    );
  });

  it("refuses a Reviewer whose bundle is behind the merge base, naming the merge base", async () => {
    gitAnswers({
      [MERGE_BASE]: GIT_ANSWER(`${BASE}\n`),
      [STAMP_TO_BASE]: GIT_ANSWER(
        "tools/harness/src/a.ts\ntools/harness/src/b.ts\n",
      ),
      [CLAUDE_SINCE_BASE]: GIT_ANSWER(""),
    });

    await expect(bundleGate(deps, STAMP_OF, REVIEWER)).resolves.toEqual({
      error: `The harness bundle (built at ${STAMP}) is older than the sources under tools/harness at the merge base ${BASE_SHORT}: 2 files changed since. ${LEAD}`,
      code: FAILED,
    });
  });

  it("holds a Reviewer's head that changes .claude since the merge base, before any bundle is compared", async () => {
    gitAnswers({
      [MERGE_BASE]: GIT_ANSWER(`${BASE}\n`),
      [CLAUDE_SINCE_BASE]: GIT_ANSWER(".claude/skills/review/SKILL.md\n"),
    });

    await expect(bundleGate(deps, STAMP_OF, REVIEWER)).resolves.toEqual({
      error: `The head changes 1 file under .claude since its merge base ${BASE_SHORT}. The Reviewer reads its own definition from .claude, so hold this head. Report blocked to your lead.`,
      code: FAILED,
    });
    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "git",
      ["diff", "--name-only", STAMP, BASE, "--", "tools/harness"],
      expect.anything(),
    );
  });

  it("refuses a Reviewer when git finds no merge base, naming git's reason", async () => {
    gitAnswers({
      [MERGE_BASE]: GIT_ANSWER("", 1, "fatal: no merge base\n"),
    });

    await expect(bundleGate(deps, STAMP_OF, REVIEWER)).resolves.toEqual({
      error:
        "Could not find the merge base of this head and origin/main: fatal: no merge base. Fetch origin/main in this worktree, then rerun session spawn.",
      code: FAILED,
    });
  });
});

describe("bundleGate keeps every other role on the bundle check against this worktree", () => {
  it("never asks for a merge base for a writer, and compares with HEAD", async () => {
    answer(GIT_ANSWER("tools/harness/src/a.ts\n"));

    await bundleGate(deps, STAMP_OF, WRITER);

    expect(deps.runner.run).not.toHaveBeenCalledWith(
      "git",
      ["merge-base", "HEAD", "origin/main"],
      expect.anything(),
    );
  });
});
