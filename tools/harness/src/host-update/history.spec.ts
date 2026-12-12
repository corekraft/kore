import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { needsGitHubFacts, type CommitChange } from "./accept-rule.js";
import { listCommits, readChanges } from "./git-history.js";
import {
  ghPathGetter,
  readCheckRuns,
  readPullRequests,
  readRepositoryName,
  type PathGetter,
} from "./github-facts.js";
import { readCommitFacts } from "./history.js";
import { HostUpdateReadError } from "./read-error.js";

vi.mock("./accept-rule.js", () => ({ needsGitHubFacts: vi.fn() }));
vi.mock("./git-history.js", () => ({
  listCommits: vi.fn(),
  readChanges: vi.fn(),
}));
vi.mock("./github-facts.js", () => ({
  ghPathGetter: vi.fn(),
  readCheckRuns: vi.fn(),
  readPullRequests: vi.fn(),
  readRepositoryName: vi.fn(),
}));

const ROOT = "/repo";
const commandRun = vi.fn();
const runner: Runner = { run: commandRun };
const getter: PathGetter = vi.fn();
const commit = { sha: "a", parents: ["p"] };
const pull = { base: "main", mergeCommitSha: "a", mergedBy: "someone" };

const run = {
  job: "check",
  conclusion: "success",
  app: "github-actions",
  sha: "a",
  workflow: ".github/workflows/check.yml",
  event: "push",
  branch: "main",
};

const options = { main: "origin/main", since: "applied" };

const read = () => readCommitFacts(runner, ROOT, options);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ghPathGetter).mockReturnValue(getter);
  vi.mocked(readRepositoryName).mockResolvedValue("corekraft/kore");
  vi.mocked(listCommits).mockResolvedValue([commit]);
  vi.mocked(readChanges).mockResolvedValue({ paths: ["x"], links: ["x"] });
  vi.mocked(needsGitHubFacts).mockReturnValue(true);
  vi.mocked(readPullRequests).mockResolvedValue({
    pullRequests: [pull],
    unread: ["pulls cut off"],
  });
  vi.mocked(readCheckRuns).mockResolvedValue({
    runs: [run],
    unread: ["runs cut off"],
  });
});

describe("readCommitFacts", () => {
  it("joins what git and GitHub say about each commit, keeping every partial read", async () => {
    await expect(read()).resolves.toStrictEqual([
      {
        sha: "a",
        parents: ["p"],
        paths: ["x"],
        links: ["x"],
        unread: ["pulls cut off", "runs cut off"],
        pullRequests: [pull],
        runs: [run],
      },
    ]);
    expect(listCommits).toHaveBeenCalledWith(runner, ROOT, {
      main: "origin/main",
      since: "applied",
    });
    expect(readChanges).toHaveBeenCalledWith(runner, ROOT, commit);
    expect(needsGitHubFacts).toHaveBeenCalledWith({
      parents: ["p"],
      paths: ["x"],
      links: ["x"],
    });
    expect(readPullRequests).toHaveBeenCalledWith(
      getter,
      "corekraft/kore",
      "a",
    );
    expect(readCheckRuns).toHaveBeenCalledWith(getter, "corekraft/kore", "a");
  });

  it("reads GitHub through the given getter and repository, and names no repository through gh", async () => {
    const other: PathGetter = vi.fn();
    const source = { get: other, repo: "fork/kore" };
    await readCommitFacts(runner, ROOT, options, source);
    expect(readRepositoryName).not.toHaveBeenCalled();
    expect(ghPathGetter).not.toHaveBeenCalled();
    expect(readPullRequests).toHaveBeenCalledWith(other, "fork/kore", "a");
    expect(readCheckRuns).toHaveBeenCalledWith(other, "fork/kore", "a");
  });

  it("sends no gh command through the runner when given a source, while git still reads through it", async () => {
    const source = { get: vi.fn(), repo: "fork/kore" };
    await readCommitFacts(runner, ROOT, options, source);
    expect(commandRun).not.toHaveBeenCalledWith(
      "gh",
      expect.anything(),
      expect.anything(),
    );
    expect(listCommits).toHaveBeenCalledWith(runner, ROOT, options);
    expect(readChanges).toHaveBeenCalledWith(runner, ROOT, commit);
  });

  it("reads no pull request or check run for a commit that its paths alone decide, so the history stays under the API limit", async () => {
    vi.mocked(needsGitHubFacts).mockReturnValue(false);
    const [fact] = await read();
    expect(fact).toMatchObject({ unread: [], pullRequests: [], runs: [] });
    expect(readPullRequests).not.toHaveBeenCalled();
    expect(readCheckRuns).not.toHaveBeenCalled();
  });

  it.each([
    ["the repository name", readRepositoryName],
    ["the commit list", listCommits],
    ["the changed paths", readChanges],
    ["the pull requests", readPullRequests],
    ["the check runs", readCheckRuns],
  ])("returns no fact at all when reading %s fails", async (_what, reading) => {
    vi.mocked(reading).mockRejectedValue(new HostUpdateReadError("failed"));
    await expect(read()).rejects.toThrow(HostUpdateReadError);
  });
});

describe("readCommitFacts with a given needs", () => {
  it("reads no pull request or check run when the given needs says no, and asks it about each commit's changes", async () => {
    const needs = vi.fn().mockReturnValue(false);
    const [fact] = await readCommitFacts(
      runner,
      ROOT,
      options,
      undefined,
      needs,
    );
    expect(needs).toHaveBeenCalledWith({
      parents: ["p"],
      paths: ["x"],
      links: ["x"],
    });
    expect(needsGitHubFacts).not.toHaveBeenCalled();
    expect(fact).toMatchObject({ unread: [], pullRequests: [], runs: [] });
    expect(readPullRequests).not.toHaveBeenCalled();
    expect(readCheckRuns).not.toHaveBeenCalled();
  });
});

const threeCommits = [
  { sha: "a", parents: ["p"] },
  { sha: "b", parents: ["a"] },
  { sha: "c", parents: ["b"] },
];

const readShas = (mock: { mock: { calls: unknown[][] } }) =>
  mock.mock.calls.map((call) => call[2]);

describe("readCommitFacts with a read cap", () => {
  beforeEach(() => {
    vi.mocked(listCommits).mockResolvedValue(threeCommits);
  });

  it("reads GitHub for every commit when no cap is given", async () => {
    await readCommitFacts(runner, ROOT, options, undefined);
    expect(readShas(vi.mocked(readPullRequests))).toEqual(["a", "b", "c"]);
  });

  it("reads GitHub for the oldest commits up to the cap, so a cap of 2 reads at most two commits", async () => {
    await readCommitFacts(runner, ROOT, { ...options, cap: 2 });
    expect(readShas(vi.mocked(readPullRequests))).toEqual(["a", "b"]);
    expect(readShas(vi.mocked(readCheckRuns))).toEqual(["a", "b"]);
  });

  it("marks each commit past the cap as not read, so the rule holds it for that reason", async () => {
    const facts = await readCommitFacts(runner, ROOT, {
      ...options,
      cap: 2,
    });
    expect(facts[2]).toStrictEqual({
      sha: "c",
      parents: ["b"],
      paths: ["x"],
      links: ["x"],
      unread: [
        "the GitHub facts of commit c are not read in this run, because this run reads at most 2 commits from GitHub. A later run reads them.",
      ],
      pullRequests: [],
      runs: [],
    });
  });

  it("does not count a commit that needs no GitHub fact toward the cap", async () => {
    const needs = vi.fn(
      (change: CommitChange) =>
        change.parents.includes("a") || change.parents.includes("b"),
    );
    await readCommitFacts(
      runner,
      ROOT,
      { ...options, cap: 1 },
      undefined,
      needs,
    );
    expect(readShas(vi.mocked(readPullRequests))).toEqual(["b"]);
  });
});

describe("readCommitFacts stops at a held commit", () => {
  beforeEach(() => {
    vi.mocked(listCommits).mockResolvedValue(threeCommits);
  });

  it("reads no GitHub fact for a commit after a held commit, and stops at the first held one", async () => {
    const held = vi.fn((fact: { sha: string }) => fact.sha === "a");
    const facts = await readCommitFacts(runner, ROOT, {
      ...options,
      held,
    });
    expect(readShas(vi.mocked(readPullRequests))).toEqual(["a"]);
    expect(facts[1]).toMatchObject({
      sha: "b",
      unread: [
        "the GitHub facts of commit b are not read in this run, because commit a before it is held. A later run reads them once commit a is accepted.",
      ],
      pullRequests: [],
      runs: [],
    });
    expect(facts[2]).toMatchObject({
      sha: "c",
      unread: [expect.stringContaining("because commit a before it is held")],
    });
  });
});
