import { describe, expect, it, vi } from "vitest";
import type { SampleBreak } from "../judge/index.js";
import type { FileSystem, Runner } from "../runtime/index.js";
import { BREAK_TITLE, BreakFiler, OVERLAY } from "./review-sample-break.js";

const ROOT = "/repo";
const SCRATCH = "/scratch";
const DIR = "/scratch/light-path-off-12";
const BRANCH = "light-sample/light-path-off-12";
const ISSUE = "https://github.com/corekraft/kore/issues/12";
const PULL = "https://github.com/corekraft/kore/pull/40";
const OVERLAY_TEXT =
  '{\n  "features": {\n    "light-path": true,\n    "owner-writer": true\n  }\n}\n';
const BREAK: SampleBreak = {
  pr: 7,
  title: "Light merge 7",
  url: "https://github.com/corekraft/kore/pull/7",
  findings: ["a rule break"],
};
const MEASURE = { sampled: 60, ruleBreaks: 2, limitPassed: true };

function runnerWith(failing?: string) {
  return vi.fn(async (_command: string, args: string[]) => {
    const fails = args[0] === failing;
    const url = args[0] === "issue" ? ISSUE : PULL;
    return {
      code: fails ? 1 : 0,
      stderr: fails ? "refused" : "",
      stdout: fails ? "" : `${url}\n`,
    };
  });
}

function fsWith(text = OVERLAY_TEXT) {
  return {
    readFile: vi.fn(async () => text),
    writeFile: vi.fn(async () => undefined),
  };
}

function filerOf(
  runner: ReturnType<typeof runnerWith>,
  fs: ReturnType<typeof fsWith>,
  env: Readonly<Record<string, string | undefined>> = {},
): BreakFiler {
  return new BreakFiler(
    { run: runner } as unknown as Runner,
    fs as unknown as FileSystem,
    ROOT,
    SCRATCH,
    env,
  );
}

describe("the break filer files the break issue", () => {
  it("signs the break issue with a sender line", async () => {
    const runner = runnerWith();
    await filerOf(runner, fsWith()).fileIssue([BREAK], MEASURE);

    expect(runner).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "create",
        "--title",
        BREAK_TITLE,
        "--body",
        expect.stringMatching(/^sender: the main session \(review sample\)\n/),
      ],
      { cwd: ROOT },
    );
  });

  it("refuses to file the break issue when the session that runs it cannot be named", async () => {
    const runner = runnerWith();
    const filer = filerOf(runner, fsWith(), { KORE_ROLE: "factory-lead" });

    await expect(filer.fileIssue([BREAK], MEASURE)).rejects.toThrow(
      "KORE_AGENT is not set",
    );
    expect(runner).not.toHaveBeenCalled();
  });

  it("files an issue that names each breaking merge and the measure", async () => {
    const runner = runnerWith();
    const url = await filerOf(runner, fsWith()).fileIssue([BREAK], MEASURE);

    expect(url).toBe(ISSUE);
    expect(runner).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "create",
        "--title",
        BREAK_TITLE,
        "--body",
        expect.stringContaining(
          "[Light merge 7](https://github.com/corekraft/kore/pull/7): a rule break",
        ),
      ],
      { cwd: ROOT },
    );
    expect(runner).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "create",
        "--title",
        BREAK_TITLE,
        "--body",
        expect.stringContaining("2 rule breaks in 60 sampled light merges"),
      ],
      { cwd: ROOT },
    );
  });

  it("refuses when gh prints no issue URL", async () => {
    const runner = vi.fn(async () => ({ code: 0, stderr: "", stdout: "" }));
    const filer = filerOf(runner, fsWith());

    await expect(filer.fileIssue([BREAK], MEASURE)).rejects.toThrow(
      "printed no issue URL",
    );
  });
});

describe("the break filer turns the flag off through a pull request", () => {
  it("sets light-path to false in the local overlay and changes no other line", async () => {
    const fs = fsWith();
    await filerOf(runnerWith(), fs).turnOff(ISSUE);

    expect(fs.writeFile).toHaveBeenCalledWith(
      `${DIR}/${OVERLAY}`,
      OVERLAY_TEXT.replace('"light-path": true', '"light-path": false'),
    );
  });

  it("commits only the overlay and opens a pull request that declares no-behaviour-change and refers to the issue", async () => {
    const runner = runnerWith();
    const url = await filerOf(runner, fsWith()).turnOff(ISSUE);

    expect(url).toBe(PULL);
    expect(runner).toHaveBeenCalledWith("git", ["add", OVERLAY], { cwd: DIR });
    expect(runner).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining([
        "pr",
        "create",
        "--head",
        BRANCH,
        "--body",
        expect.stringMatching(
          /Refs #12[\s\S]*Safety pattern: no-behaviour-change/,
        ),
      ]),
      { cwd: DIR },
    );
  });
});

describe("the break filer signs the flag-off pull request and repeats it safely", () => {
  it("signs the flag-off pull request with a sender line", async () => {
    const runner = runnerWith();
    await filerOf(runner, fsWith()).turnOff(ISSUE);

    expect(runner).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining([
        "--body",
        expect.stringMatching(/^sender: the main session \(review sample\)\n/),
      ]),
      { cwd: DIR },
    );
  });

  it("replaces a flag-off branch that a failed run left on the remote", async () => {
    const runner = runnerWith();
    await filerOf(runner, fsWith()).turnOff(ISSUE);

    expect(runner).toHaveBeenCalledWith(
      "git",
      ["push", "--force-with-lease", "origin", BRANCH],
      { cwd: DIR },
    );
  });

  it("refuses when origin/main does not set light-path to true, and opens no pull request", async () => {
    const runner = runnerWith();
    const fs = fsWith(OVERLAY_TEXT.replace("true", "false"));

    await expect(filerOf(runner, fs).turnOff(ISSUE)).rejects.toThrow(
      "already off there",
    );
    expect(runner).not.toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining(["create"]),
      expect.anything(),
    );
  });

  it("removes its scratch worktree and local branch when the pull request fails", async () => {
    const runner = runnerWith("pr");
    const filer = filerOf(runner, fsWith());

    await expect(filer.turnOff(ISSUE)).rejects.toThrow("`gh pr` failed");
    expect(runner).toHaveBeenCalledWith(
      "git",
      ["worktree", "remove", "--force", DIR],
      { cwd: ROOT },
    );
    expect(runner).toHaveBeenCalledWith("git", ["branch", "-D", BRANCH], {
      cwd: ROOT,
    });
  });
});
