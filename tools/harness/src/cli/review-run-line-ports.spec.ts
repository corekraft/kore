import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { runLinePorts } from "./review-run-io.js";

const ROOT = "/work/fix-x";
const HEAD = "aaaa111122223333444455556666777788889999";
const BASE = "bbbb111122223333444455556666777788889999";
const BUNDLE = "cccc111122223333444455556666777788889999";

let runner: { run: ReturnType<typeof vi.fn<Runner["run"]>> };
let git: Map<string, RunResult>;

const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: "" });
const fail: RunResult = { code: 1, stdout: "", stderr: "fatal" };

function ports() {
  const tool = vi.fn((_command: string, args: string[]) =>
    Promise.resolve(git.get(args.join(" "))?.stdout ?? ""),
  );
  return runLinePorts({ runner, env: {} }, ROOT, tool);
}

beforeEach(() => {
  git = new Map();
  runner = { run: vi.fn<Runner["run"]>() };
  runner.run.mockImplementation((_command, args) =>
    Promise.resolve(git.get(args.join(" ")) ?? ok("")),
  );
  vi.stubGlobal("__HARNESS_COMMIT__", BUNDLE);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("runLine names this worktree's branch, its HEAD and the bundle that runs the review", () => {
  it("formats the review-run line from the branch, the full HEAD and the bundle commit", async () => {
    git.set("rev-parse --abbrev-ref HEAD", ok("fix-x\n"));
    git.set("rev-parse HEAD", ok(`${HEAD}\n`));

    await expect(ports().runLine()).resolves.toBe(
      `review-run: worktree fix-x at ${HEAD}, bundle ${BUNDLE}`,
    );
  });
});

describe("bundleSound says whether the bundle equals tools/harness at the merge base of the head and main", () => {
  it("answers yes when the bundle's tools/harness equals the merge base's", async () => {
    git.set(`merge-base ${HEAD} origin/main`, ok(`${BASE}\n`));
    git.set(`diff --quiet ${BUNDLE} ${BASE} -- tools/harness`, ok(""));

    await expect(ports().bundleSound(BUNDLE, HEAD)).resolves.toEqual({
      sound: true,
    });
  });

  it("answers no, with no git error, when the bundle's tools/harness differs from the merge base's", async () => {
    git.set(`merge-base ${HEAD} origin/main`, ok(`${BASE}\n`));
    git.set(`diff --quiet ${BUNDLE} ${BASE} -- tools/harness`, {
      code: 1,
      stdout: "",
      stderr: "",
    });

    await expect(ports().bundleSound(BUNDLE, HEAD)).resolves.toEqual({
      sound: false,
    });
  });

  it("names git's error when the diff against the merge base cannot run", async () => {
    git.set(`merge-base ${HEAD} origin/main`, ok(`${BASE}\n`));
    git.set(`diff --quiet ${BUNDLE} ${BASE} -- tools/harness`, {
      code: 128,
      stdout: "",
      stderr: "fatal: bad object",
    });

    await expect(ports().bundleSound(BUNDLE, HEAD)).resolves.toEqual({
      sound: false,
      gitError: `git could not compare the bundle with the merge base ${BASE}: fatal: bad object`,
    });
  });

  it("answers no, with no git error and no git call, when the review ran from a bundle with no stamp", async () => {
    await expect(ports().bundleSound("none", HEAD)).resolves.toEqual({
      sound: false,
    });
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("names git's error, and diffs nothing, when git finds no merge base with main, such as a head not fetched", async () => {
    git.set(`merge-base ${HEAD} origin/main`, fail);

    await expect(ports().bundleSound(BUNDLE, HEAD)).resolves.toEqual({
      sound: false,
      gitError:
        "git could not find the merge base of the head and origin/main: fatal",
    });
    expect(runner.run).not.toHaveBeenCalledWith(
      "git",
      expect.arrayContaining(["diff"]),
      expect.anything(),
    );
  });
});
