import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { JUDGE_APP } from "./allowlist.js";
import {
  readChecks,
  readPullRequests,
  readRepositoryName,
} from "./github-facts.js";
import { HostUpdateReadError } from "./read-error.js";

const ROOT = "/repo";
const REPO = "corekraft/kore";
const PULLS = "api --method GET repos/corekraft/kore/commits/a/pulls";
const RUNS = "api --method GET repos/corekraft/kore/commits/a/check-runs";

type Answer = Partial<RunResult>;

function runnerWith(answers: Record<string, Answer>) {
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    const key = args.join(" ");
    const hit = Object.entries(answers).find(([prefix]) =>
      key.startsWith(prefix),
    );
    if (hit === undefined) {
      throw new Error(`unexpected call: ${key}`);
    }
    return { stdout: "", stderr: "", code: 0, ...hit[1] };
  });
  return { run } satisfies Runner;
}

const answering = (prefix: string, value: unknown) =>
  runnerWith({ [prefix]: { stdout: JSON.stringify(value) } });

const called = (runner: ReturnType<typeof runnerWith>, path: string) =>
  expect(runner.run).toHaveBeenCalledWith(
    "gh",
    ["api", "--method", "GET", path],
    { cwd: ROOT },
  );

const pullsFrom = (runner: Runner) => readPullRequests(runner, ROOT, REPO, "a");

const checksFrom = (items: unknown[], total: unknown = items.length) =>
  readChecks(
    answering(RUNS, { total_count: total, check_runs: items }),
    ROOT,
    REPO,
    "a",
  );

const other = { number: 1, base: { ref: "release" }, merge_commit_sha: "z" };

describe("readRepositoryName", () => {
  it("names the repository gh is in", async () => {
    const runner = answering("repo view", { nameWithOwner: REPO });
    await expect(readRepositoryName(runner, ROOT)).resolves.toBe(REPO);
  });

  it("refuses when gh cannot name the repository, rather than reading a guessed one", async () => {
    const runner = runnerWith({
      "repo view": { code: 1, stderr: "no git remote" },
    });
    await expect(readRepositoryName(runner, ROOT)).rejects.toThrow(
      /could not name the repository: no git remote/,
    );
  });
});

describe("readPullRequests", () => {
  it("reads a full page of a commit's pull requests, with their base and merge commit", async () => {
    const runner = answering(PULLS, [other]);
    await expect(pullsFrom(runner)).resolves.toStrictEqual({
      pullRequests: [
        { base: "release", mergeCommitSha: "z", mergedBy: undefined },
      ],
      unread: [],
    });
    called(runner, "repos/corekraft/kore/commits/a/pulls?per_page=100");
  });

  it("reads the merger of a pull request merged into main from the pull request itself, since the commit's list omits it", async () => {
    const runner = runnerWith({
      [PULLS]: {
        stdout: JSON.stringify([
          {
            number: 4008,
            base: { ref: "main" },
            merge_commit_sha: "a",
            merged_by: null,
          },
        ]),
      },
      "api --method GET repos/corekraft/kore/pulls/4008": {
        stdout: JSON.stringify({ merged_by: { login: JUDGE_APP } }),
      },
    });
    await expect(pullsFrom(runner)).resolves.toMatchObject({
      pullRequests: [
        { base: "main", mergeCommitSha: "a", mergedBy: JUDGE_APP },
      ],
    });
  });

  it("refuses when gh cannot read the merger of a pull request merged into main", async () => {
    const runner = runnerWith({
      [PULLS]: {
        stdout: JSON.stringify([
          { number: 9, base: { ref: "main" }, merge_commit_sha: "a" },
        ]),
      },
      "api --method GET repos/corekraft/kore/pulls/9": {
        code: 1,
        stderr: "HTTP 502",
      },
    });
    await expect(pullsFrom(runner)).rejects.toThrow(
      /could not read pull request 9: HTTP 502/,
    );
  });

  it("refuses when gh cannot read a commit's pull requests, naming the commit", async () => {
    const runner = runnerWith({ [PULLS]: { code: 1, stderr: "HTTP 503" } });
    await expect(pullsFrom(runner)).rejects.toThrow(
      /could not read the pull requests of commit a: HTTP 503/,
    );
  });

  it("reports the list as partial when it fills its page", async () => {
    const full = Array.from({ length: 100 }, () => other);
    const { unread } = await pullsFrom(answering(PULLS, full));
    expect(unread.join()).toContain("pull request list may be cut off");
  });

  it("reports the list as partial when one entry is unreadable", async () => {
    const { unread } = await pullsFrom(answering(PULLS, [other, null]));
    expect(unread.join()).toContain("an unreadable pull request");
  });
});

describe("readChecks", () => {
  it("reads the latest check runs of a commit by name, and an unfinished run as pending", async () => {
    const runner = answering(RUNS, {
      total_count: 2,
      check_runs: [
        { name: "check", conclusion: "success" },
        { name: "full", conclusion: null },
      ],
    });
    await expect(readChecks(runner, ROOT, REPO, "a")).resolves.toStrictEqual({
      checks: { check: "success", full: "pending" },
      unread: [],
    });
    called(
      runner,
      "repos/corekraft/kore/commits/a/check-runs?filter=latest&per_page=100",
    );
  });

  it.each([
    ["failure", "failure"],
    [null, "pending"],
    ["skipped", "skipped"],
  ])(
    "lets a run that concluded %s win over a success of the same name, in either order",
    async (conclusion, expected) => {
      const good = { name: "check", conclusion: "success" };
      const bad = { name: "check", conclusion };
      for (const listed of [
        [good, bad],
        [bad, good],
      ]) {
        const { checks } = await checksFrom(listed);
        expect(checks).toStrictEqual({ check: expected });
      }
    },
  );

  it.each([
    ["counts more runs than the page lists", 101, "lists 1 of 101 check runs"],
    ["gives no count", null, "an unknown number of check runs"],
  ])(
    "reports the runs as partial when GitHub %s",
    async (_case, total, why) => {
      const listed = [{ name: "check", conclusion: "success" }];
      const { unread } = await checksFrom(listed, total);
      expect(unread.join()).toContain(why);
    },
  );

  it("reports the runs as partial when a run has no name", async () => {
    const { unread } = await checksFrom([null]);
    expect(unread.join()).toContain("a check run with no name");
  });

  it("refuses an unreadable check-run answer rather than reading it as green", async () => {
    const runner = runnerWith({ [RUNS]: { stdout: "not json" } });
    await expect(readChecks(runner, ROOT, REPO, "a")).rejects.toThrow(
      HostUpdateReadError,
    );
    await expect(readChecks(runner, ROOT, REPO, "a")).rejects.toThrow(
      /unreadable answer for the check runs of commit a/,
    );
  });
});
