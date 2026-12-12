import { join } from "node:path";
import { rm, stat } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { HostUpdateReadError } from "./read-error.js";
import { fetchReleaseTag, syncBareClone } from "./bare-clone.js";

vi.mock("node:fs/promises", () => ({ stat: vi.fn(), rm: vi.fn() }));

const CLONE = "/cache/kore.git";
const URL = "https://github.com/corekraft/kore.git";
const SHA = "b".repeat(40);
const TIMEOUT = { timeoutMs: 300_000 };

const missing = () =>
  Object.assign(new Error("no such file"), { code: "ENOENT" });

const answer = (partial: Partial<RunResult>): RunResult => ({
  stdout: "",
  stderr: "",
  code: 0,
  ...partial,
});

function runnerWith(given: Partial<RunResult> = {}) {
  const run = vi.fn(async (_command: string, args: readonly string[]) =>
    args[0] === "rev-parse" ? answer({ stdout: `${SHA}\n` }) : answer(given),
  );
  return { run, runner: { run } satisfies Runner };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("syncBareClone without a clone", () => {
  it("clones main into a missing clone and returns its commit", async () => {
    vi.mocked(stat).mockRejectedValue(missing());
    const { run, runner } = runnerWith();

    await expect(syncBareClone(runner, CLONE)).resolves.toBe(SHA);

    expect(stat).toHaveBeenCalledWith(join(CLONE, "HEAD"));
    expect(rm).toHaveBeenCalledWith(CLONE, { recursive: true, force: true });
    expect(run.mock.calls).toContainEqual([
      "git",
      [
        "clone",
        "--bare",
        "--single-branch",
        "--branch",
        "main",
        "--no-tags",
        URL,
        CLONE,
      ],
      TIMEOUT,
    ]);
    expect(run.mock.calls.at(-1)).toEqual([
      "git",
      ["rev-parse", "--verify", "--end-of-options", "refs/heads/main^{commit}"],
      { cwd: CLONE },
    ]);
  });
});

describe("syncBareClone with a clone", () => {
  it("fetches main into an existing clone without removing it", async () => {
    vi.mocked(stat).mockResolvedValue({} as Awaited<ReturnType<typeof stat>>);
    const { run, runner } = runnerWith();

    await expect(syncBareClone(runner, CLONE)).resolves.toBe(SHA);

    expect(rm).not.toHaveBeenCalled();
    expect(run.mock.calls).toContainEqual([
      "git",
      ["fetch", "--no-tags", URL, "+refs/heads/main:refs/heads/main"],
      { cwd: CLONE, timeoutMs: 300_000 },
    ]);
    expect(run.mock.calls).not.toContainEqual([
      "git",
      expect.arrayContaining(["clone"]),
      expect.anything(),
    ]);
  });
});

describe("fetchReleaseTag", () => {
  it("fetches only the named release tag into the clone, and no other tag", async () => {
    const { run, runner } = runnerWith();

    await fetchReleaseTag(runner, CLONE, "v0.59.0");

    expect(run.mock.calls).toEqual([
      [
        "git",
        ["fetch", "--no-tags", URL, "+refs/tags/v0.59.0:refs/tags/v0.59.0"],
        { cwd: CLONE, timeoutMs: 300_000 },
      ],
    ]);
  });

  it("refuses a tag that is not vX.Y.Z, and runs no git", async () => {
    const { run, runner } = runnerWith();

    await expect(
      fetchReleaseTag(runner, CLONE, "v0.59.0:refs/heads/main"),
    ).rejects.toThrow(
      "the release tag v0.59.0:refs/heads/main is not vX.Y.Z. Pass the tag of the newest release.",
    );
    expect(run).not.toHaveBeenCalled();
  });
});

describe("syncBareClone failures", () => {
  it("throws naming the git subcommand and exit code when the clone fails", async () => {
    vi.mocked(stat).mockRejectedValue(missing());
    const { runner } = runnerWith({ code: 128, stderr: "fatal: denied" });

    const failure = syncBareClone(runner, CLONE);

    await expect(failure).rejects.toBeInstanceOf(HostUpdateReadError);
    await expect(failure).rejects.toThrow(
      "git clone failed with exit code 128",
    );
  });

  it("throws naming the git subcommand and exit code when the fetch fails", async () => {
    vi.mocked(stat).mockResolvedValue({} as Awaited<ReturnType<typeof stat>>);
    const { runner } = runnerWith({ code: 1 });

    await expect(syncBareClone(runner, CLONE)).rejects.toThrow(
      "git fetch failed with exit code 1",
    );
  });

  it("tells the user how to fix a failed git command", async () => {
    vi.mocked(stat).mockResolvedValue({} as Awaited<ReturnType<typeof stat>>);
    const { runner } = runnerWith({ code: 1 });

    await expect(syncBareClone(runner, CLONE)).rejects.toThrow(
      `Check that git is installed and that github.com is reachable, then rerun. If it fails again, remove ${CLONE}.`,
    );
  });

  it("says the command ran past the timeout when git exits with 124", async () => {
    vi.mocked(stat).mockResolvedValue({} as Awaited<ReturnType<typeof stat>>);
    const { runner } = runnerWith({ code: 124 });

    await expect(syncBareClone(runner, CLONE)).rejects.toThrow(
      "The command ran past the 300 second timeout.",
    );
  });

  it("says git could not be started when git exits with 127", async () => {
    vi.mocked(stat).mockResolvedValue({} as Awaited<ReturnType<typeof stat>>);
    const { runner } = runnerWith({ code: 127 });

    await expect(syncBareClone(runner, CLONE)).rejects.toThrow(
      "git could not be started.",
    );
  });

  it("keeps git's stderr out of the thrown message", async () => {
    vi.mocked(stat).mockResolvedValue({} as Awaited<ReturnType<typeof stat>>);
    const { runner } = runnerWith({
      code: 1,
      stderr: "fatal: token ghp_secret in the URL",
    });

    const failure = await syncBareClone(runner, CLONE).catch(
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(HostUpdateReadError);
    expect((failure as Error).message).not.toContain("ghp_secret");
  });

  it("throws with the error code when stat fails for a reason other than a missing file", async () => {
    vi.mocked(stat).mockRejectedValue(
      Object.assign(new Error("denied"), { code: "EACCES" }),
    );
    const { run, runner } = runnerWith();

    const failure = syncBareClone(runner, CLONE);

    await expect(failure).rejects.toBeInstanceOf(HostUpdateReadError);
    await expect(failure).rejects.toThrow(
      `could not read the bare clone (EACCES) at ${CLONE}. Check the permissions of ${CLONE}, or remove it, then rerun.`,
    );
    expect(run).not.toHaveBeenCalled();
    expect(rm).not.toHaveBeenCalled();
  });
});
