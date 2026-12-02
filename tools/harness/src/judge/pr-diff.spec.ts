import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { readPrDiff } from "./pr-diff.js";

const ROOT = "/repo";
const REPO = "corekraft/kore";
const BASE = "base1111";
const HEAD = "head2222";
const MERGE_BASE = "mb333333";
const FIX = "Rerun the command.";
const RAW = "diff --git a/a.ts b/a.ts\n+x\n";
const LOCAL = "diff --git a/b.ts b/b.ts\n+y\n";
const TOO_LARGE =
  "could not find pull request diff: HTTP 406: Sorry, the diff exceeded the maximum number of files (300). Consider using 'List pull requests files' API or locally cloning the repository instead. (https://api.github.com/repos/corekraft/kore/pulls/3081)\n";

const GH_DIFF = ["pr", "diff", "42", "--repo", REPO];
const GH_VIEW = [
  "pr",
  "view",
  "42",
  "--json",
  "baseRefOid,headRefOid",
  "--repo",
  REPO,
];
const GIT_FETCH = [
  "fetch",
  "--quiet",
  `https://github.com/${REPO}.git`,
  BASE,
  HEAD,
];
const GIT_MERGE_BASE = ["merge-base", BASE, HEAD];
const GIT_DIFF = [
  "diff",
  "--no-color",
  "--no-ext-diff",
  "-M",
  MERGE_BASE,
  HEAD,
];

const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: "" });
const failure = (stderr: string): RunResult => ({
  code: 1,
  stdout: "",
  stderr,
});

let run = vi.fn<Runner["run"]>();

/** A runner that answers each command from its table, keyed by the command and its arguments. */
function runnerOf(answers: Record<string, RunResult>): Runner {
  run = vi.fn<Runner["run"]>((command, args) =>
    Promise.resolve(
      answers[`${command} ${args.join(" ")}`] ??
        failure(`unexpected: ${command} ${args.join(" ")}`),
    ),
  );
  return { run };
}

const TOO_LARGE_ANSWERS = {
  [`gh ${GH_DIFF.join(" ")}`]: failure(TOO_LARGE),
  [`gh ${GH_VIEW.join(" ")}`]: ok(
    JSON.stringify({ baseRefOid: BASE, headRefOid: HEAD }),
  ),
  [`git ${GIT_FETCH.join(" ")}`]: ok(""),
  [`git ${GIT_MERGE_BASE.join(" ")}`]: ok(`${MERGE_BASE}\n`),
  [`git ${GIT_DIFF.join(" ")}`]: ok(LOCAL),
};

const read = (runner: Runner, commits?: { base: string; head: string }) =>
  readPrDiff(runner, {
    root: ROOT,
    repo: REPO,
    pr: 42,
    fix: FIX,
    ...(commits === undefined ? {} : { commits }),
  });

describe("readPrDiff reads a pull request's diff through gh", () => {
  it("returns gh's diff and runs nothing else when gh accepts the PR", async () => {
    const runner = runnerOf({ [`gh ${GH_DIFF.join(" ")}`]: ok(RAW) });

    expect(await read(runner)).toEqual({ text: RAW, local: false });
    expect(run).toHaveBeenCalledExactlyOnceWith("gh", GH_DIFF, {
      cwd: ROOT,
    });
  });

  it("fails naming gh's reason and the fix when gh refuses for any other reason, and reads no git diff", async () => {
    const runner = runnerOf({
      [`gh ${GH_DIFF.join(" ")}`]: failure("not found\n"),
    });

    const error = await read(runner).catch((caught: unknown) => caught);

    expect(error).toEqual(
      new JudgeError(`gh pr diff failed for PR #42: not found. ${FIX}`),
    );
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("readPrDiff falls back to local git when gh refuses a diff as too large", () => {
  it("fetches the PR's base and head and returns the git diff from their merge base", async () => {
    const runner = runnerOf(TOO_LARGE_ANSWERS);

    expect(await read(runner)).toEqual({ text: LOCAL, local: true });
    expect(run.mock.calls).toEqual([
      ["gh", GH_DIFF, { cwd: ROOT }],
      ["gh", GH_VIEW, { cwd: ROOT }],
      ["git", GIT_FETCH, { cwd: ROOT }],
      ["git", GIT_MERGE_BASE, { cwd: ROOT }],
      ["git", GIT_DIFF, { cwd: ROOT }],
    ]);
  });

  it("uses the commits the caller already read, without asking gh for them again", async () => {
    const runner = runnerOf(TOO_LARGE_ANSWERS);

    expect(await read(runner, { base: BASE, head: HEAD })).toEqual({
      text: LOCAL,
      local: true,
    });
    expect(run.mock.calls.map(([, args]) => args)).toEqual([
      GH_DIFF,
      GIT_FETCH,
      GIT_MERGE_BASE,
      GIT_DIFF,
    ]);
  });
});

describe("readPrDiff names what failed when the local fallback cannot read the diff", () => {
  it("fails naming the fetch when git cannot fetch the commits, and reads no diff", async () => {
    const runner = runnerOf({
      ...TOO_LARGE_ANSWERS,
      [`git ${GIT_FETCH.join(" ")}`]: failure("no such remote\n"),
    });

    const error = await read(runner).catch((caught: unknown) => caught);

    expect(error).toEqual(
      new JudgeError(
        `gh refused the diff of PR #42 as too large, and git could not fetch its base ${BASE} and head ${HEAD} to read it locally: no such remote. Fix access to github.com/${REPO}. ${FIX}`,
      ),
    );
    expect(run.mock.calls.map(([, args]) => args)).not.toContainEqual(GIT_DIFF);
  });

  it("fails naming the merge base when git finds none", async () => {
    const runner = runnerOf({
      ...TOO_LARGE_ANSWERS,
      [`git ${GIT_MERGE_BASE.join(" ")}`]: failure(""),
    });

    await expect(read(runner)).rejects.toThrow(
      `gh refused the diff of PR #42 as too large, and git finds no merge base of ${BASE} and ${HEAD} to read it locally. Fetch the history of the PR's base branch. ${FIX}`,
    );
  });

  it("fails naming git when it cannot write the diff", async () => {
    const runner = runnerOf({
      ...TOO_LARGE_ANSWERS,
      [`git ${GIT_DIFF.join(" ")}`]: failure("bad object\n"),
    });

    await expect(read(runner)).rejects.toThrow(
      `gh refused the diff of PR #42 as too large, and git could not write it locally: bad object. ${FIX}`,
    );
  });

  it("fails naming gh when it returns unreadable commits for the PR", async () => {
    const runner = runnerOf({
      ...TOO_LARGE_ANSWERS,
      [`gh ${GH_VIEW.join(" ")}`]: ok("not json"),
    });

    await expect(read(runner)).rejects.toThrow(
      `gh returned unreadable commits for PR #42, so its too-large diff cannot be read locally. ${FIX}`,
    );
  });

  it("fails naming gh when it cannot read the PR's commits", async () => {
    const runner = runnerOf({
      ...TOO_LARGE_ANSWERS,
      [`gh ${GH_VIEW.join(" ")}`]: failure("rate limited\n"),
    });

    await expect(read(runner)).rejects.toThrow(
      `gh pr view failed for PR #42: rate limited. ${FIX}`,
    );
  });
});
