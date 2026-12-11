import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { JUDGE_APP } from "./allowlist.js";
import {
  ghPathGetter,
  type PathGetter,
  readPullRequests,
  readRepositoryName,
} from "./github-facts.js";
import { HostUpdateReadError } from "./read-error.js";

const ROOT = "/repo";
const REPO = "corekraft/kore";
const PULLS = "repos/corekraft/kore/commits/a/pulls?per_page=100";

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

function getterWith(answers: Record<string, unknown>) {
  return vi.fn<PathGetter>(async (path: string) => {
    if (!Object.hasOwn(answers, path)) {
      throw new Error(`unexpected path: ${path}`);
    }
    return answers[path];
  });
}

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
    const get = getterWith({ [PULLS]: [other] });
    await expect(readPullRequests(get, REPO, "a")).resolves.toStrictEqual({
      pullRequests: [
        { base: "release", mergeCommitSha: "z", mergedBy: undefined },
      ],
      unread: [],
    });
    expect(get).toHaveBeenCalledExactlyOnceWith(
      PULLS,
      "the pull requests of commit a",
    );
  });

  it("reads the merger of a pull request merged into main from the pull request itself, since the commit's list omits it", async () => {
    const get = getterWith({
      [PULLS]: [
        {
          number: 4008,
          base: { ref: "main" },
          merge_commit_sha: "a",
          merged_by: null,
        },
      ],
      "repos/corekraft/kore/pulls/4008": {
        merged_by: { login: JUDGE_APP },
      },
    });
    await expect(readPullRequests(get, REPO, "a")).resolves.toMatchObject({
      pullRequests: [
        { base: "main", mergeCommitSha: "a", mergedBy: JUDGE_APP },
      ],
    });
    expect(get).toHaveBeenCalledWith(
      "repos/corekraft/kore/pulls/4008",
      "pull request 4008",
    );
  });

  it("refuses when the merger of a pull request merged into main cannot be read, rather than leaving it unnamed", async () => {
    const failure = new HostUpdateReadError("could not read pull request 9");
    const get = vi.fn<PathGetter>(async (path: string) => {
      if (path === PULLS) {
        return [{ number: 9, base: { ref: "main" }, merge_commit_sha: "a" }];
      }
      throw failure;
    });
    await expect(readPullRequests(get, REPO, "a")).rejects.toBe(failure);
    expect(get).toHaveBeenCalledWith(
      "repos/corekraft/kore/pulls/9",
      "pull request 9",
    );
  });
});

describe("readPullRequests, an answer it cannot read in full", () => {
  it("refuses when a commit's pull requests cannot be read, naming the commit", async () => {
    const failure = new HostUpdateReadError("could not read the pull requests");
    const get = vi.fn<PathGetter>(async () => {
      throw failure;
    });
    await expect(readPullRequests(get, REPO, "a")).rejects.toBe(failure);
    expect(get).toHaveBeenCalledWith(PULLS, "the pull requests of commit a");
  });

  it.each([["not json"], [{}]])(
    "refuses an answer of %j that is not a list of pull requests",
    async (value) => {
      const read = readPullRequests(getterWith({ [PULLS]: value }), REPO, "a");
      await expect(read).rejects.toThrow(HostUpdateReadError);
      await expect(read).rejects.toThrow(
        "gh returned an unreadable answer for the pull requests of commit a",
      );
    },
  );

  it("reports the list as partial when it fills its page", async () => {
    const full = Array.from({ length: 100 }, () => other);
    const { unread } = await readPullRequests(
      getterWith({ [PULLS]: full }),
      REPO,
      "a",
    );
    expect(unread.join()).toContain("pull request list may be cut off");
  });

  it("reports the list as partial when one entry is unreadable", async () => {
    const { unread } = await readPullRequests(
      getterWith({ [PULLS]: [other, null] }),
      REPO,
      "a",
    );
    expect(unread.join()).toContain("an unreadable pull request");
  });
});

describe("ghPathGetter", () => {
  const PATH = "repos/corekraft/kore/x";

  it("reads a path through gh api and gives the parsed answer", async () => {
    const runner = answering(`api --method GET ${PATH}`, { ok: true });
    const value = await ghPathGetter(runner, ROOT)(PATH, "the thing");
    expect(value).toEqual({ ok: true });
    called(runner, PATH);
  });

  it.each([
    [{ code: 1, stderr: "HTTP 404" }, "could not read the thing: HTTP 404"],
    [{ stdout: "not json" }, "gh returned an unreadable answer for the thing"],
  ])("names the read in its failure text", async (answer, message) => {
    const runner = runnerWith({ [`api --method GET ${PATH}`]: answer });
    const read = ghPathGetter(runner, ROOT)(PATH, "the thing");
    await expect(read).rejects.toThrow(HostUpdateReadError);
    await expect(read).rejects.toThrow(message);
  });
});
