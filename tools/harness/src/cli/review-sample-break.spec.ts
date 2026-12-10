import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SampleBreak } from "../judge/index.js";
import type { FileSystem, Runner } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { BREAK_TITLE, BreakFiler, OVERLAY } from "./review-sample-break.js";

vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));

const ROOT = "/repo";
const SCRATCH = "/scratch";
const DIR = "/scratch/light-path-off-12";
const BRANCH = "light-sample/light-path-off-12";
const ISSUE = "https://github.com/corekraft/kore/issues/12";
const PULL = "https://github.com/corekraft/kore/pull/40";
const FLAG_OFF_TITLE =
  "chore(harness): turn light-path off after a sampled rule break";
const OVERLAY_TEXT =
  '{\n  "features": {\n    "light-path": true,\n    "owner-writer": true\n  }\n}\n';
const BREAK: SampleBreak = {
  pr: 7,
  title: "Light merge 7",
  url: "https://github.com/corekraft/kore/pull/7",
  findings: ["a rule break"],
};
const MEASURE = { sampled: 60, ruleBreaks: 2, limitPassed: true };
const ENV = { KORE_ROLE: "factory-lead", KORE_AGENT: "lead-a" };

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
): BreakFiler {
  return new BreakFiler(
    { run: runner } as unknown as Runner,
    fs as unknown as FileSystem,
    ROOT,
    SCRATCH,
    ENV,
  );
}

beforeEach(() => {
  vi.mocked(signedBody).mockImplementation((_env, _command, body) => ({
    body,
  }));
});

describe("the break filer files the break issue", () => {
  it("signs the issue body with the sender of its session, and files the signed body", async () => {
    vi.mocked(signedBody).mockReturnValueOnce({ body: "signed issue body" });
    const runner = runnerWith();
    await filerOf(runner, fsWith()).fileIssue([BREAK], MEASURE);

    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "review sample",
      expect.stringContaining("[Light merge 7]"),
    );
    expect(runner).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "create",
        "--title",
        BREAK_TITLE,
        "--body",
        "signed issue body",
      ],
      { cwd: ROOT },
    );
  });

  it("refuses to file the break issue when signing it refuses, and runs no gh command", async () => {
    vi.mocked(signedBody).mockReturnValueOnce({
      error:
        "KORE_AGENT is not set, so the sender line cannot name the session.",
    });
    const runner = runnerWith();

    await expect(
      filerOf(runner, fsWith()).fileIssue([BREAK], MEASURE),
    ).rejects.toThrow("KORE_AGENT is not set");
    expect(runner).not.toHaveBeenCalled();
  });
});

describe("the break filer names the breaking merges and the measure in the issue", () => {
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
      "Search the open issues titled",
    );
  });

  it("refuses when gh fails to create the issue, and says to fix it and rerun", async () => {
    const runner = vi.fn(async () => ({ code: 1, stderr: "", stdout: "" }));

    await expect(
      filerOf(runner, fsWith()).fileIssue([BREAK], MEASURE),
    ).rejects.toThrow(/`gh issue` failed.*Fix that, then run the sample again/);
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

  it("commits only the overlay, naming the break issue by its title, and opens a pull request that declares feature-flagged and refers to the issue", async () => {
    const runner = runnerWith();
    const url = await filerOf(runner, fsWith()).turnOff(ISSUE);

    expect(url).toBe(PULL);
    expect(runner).toHaveBeenCalledWith("git", ["add", OVERLAY], { cwd: DIR });
    expect(runner).toHaveBeenCalledWith(
      "git",
      [
        "commit",
        "-m",
        FLAG_OFF_TITLE,
        "-m",
        expect.stringContaining(`Issue: [${BREAK_TITLE}](${ISSUE})`),
      ],
      { cwd: DIR },
    );
    expect(runner).toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining([
        "pr",
        "create",
        "--head",
        BRANCH,
        "--body",
        expect.stringMatching(/Refs #12[\s\S]*Safety pattern: feature-flagged/),
      ]),
      { cwd: DIR },
    );
  });
});

describe("the break filer signs the flag-off pull request and repeats it safely", () => {
  it("signs the flag-off pull request body with the sender of its session", async () => {
    const runner = runnerWith();
    await filerOf(runner, fsWith()).turnOff(ISSUE);

    expect(signedBody).toHaveBeenCalledWith(
      ENV,
      "review sample",
      expect.stringMatching(/Refs #12[\s\S]*Safety pattern: feature-flagged/),
    );
  });

  it("refuses to open the flag-off pull request when signing it refuses, and commits nothing", async () => {
    vi.mocked(signedBody).mockReturnValueOnce({
      error:
        "KORE_AGENT is not set, so the sender line cannot name the session.",
    });
    const runner = runnerWith();

    await expect(filerOf(runner, fsWith()).turnOff(ISSUE)).rejects.toThrow(
      "KORE_AGENT is not set",
    );
    expect(runner).not.toHaveBeenCalledWith(
      "git",
      expect.arrayContaining(["commit"]),
      expect.anything(),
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
});

describe("the break filer clears what an interrupted run left behind", () => {
  it("prunes the remote branch that a closed pull request deleted, so the lease push is not stale", async () => {
    const runner = runnerWith();
    await filerOf(runner, fsWith()).turnOff(ISSUE);

    expect(runner).toHaveBeenCalledWith("git", ["fetch", "--prune", "origin"], {
      cwd: ROOT,
    });
  });

  it("clears a worktree that an interrupted run left behind before it adds its own", async () => {
    const runner = runnerWith();
    await filerOf(runner, fsWith()).turnOff(ISSUE);

    expect(runner).toHaveBeenCalledWith(
      "git",
      ["worktree", "remove", "--force", DIR],
      { cwd: ROOT },
    );
    expect(runner).toHaveBeenCalledWith("git", ["worktree", "prune"], {
      cwd: ROOT,
    });
    expect(runner).toHaveBeenCalledWith(
      "git",
      ["worktree", "add", "-B", BRANCH, DIR, "origin/main"],
      { cwd: ROOT },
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
