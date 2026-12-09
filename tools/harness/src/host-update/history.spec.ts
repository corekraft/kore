import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { touchesHostInput } from "./accept-rule.js";
import { listCommits, readChanges } from "./git-history.js";
import {
  readChecks,
  readPullRequests,
  readRepositoryName,
} from "./github-facts.js";
import { readCommitFacts } from "./history.js";
import { HostUpdateReadError } from "./read-error.js";

vi.mock("./accept-rule.js", () => ({ touchesHostInput: vi.fn() }));
vi.mock("./git-history.js", () => ({
  listCommits: vi.fn(),
  readChanges: vi.fn(),
}));
vi.mock("./github-facts.js", () => ({
  readChecks: vi.fn(),
  readPullRequests: vi.fn(),
  readRepositoryName: vi.fn(),
}));

const ROOT = "/repo";
const runner: Runner = { run: vi.fn() };
const commit = { sha: "a", parents: ["p"] };
const pull = { base: "main", mergeCommitSha: "a", mergedBy: "someone" };

const read = () =>
  readCommitFacts(runner, ROOT, { main: "origin/main", since: "applied" });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readRepositoryName).mockResolvedValue("corekraft/kore");
  vi.mocked(listCommits).mockResolvedValue([commit]);
  vi.mocked(readChanges).mockResolvedValue({ paths: ["x"], links: ["x"] });
  vi.mocked(touchesHostInput).mockReturnValue(true);
  vi.mocked(readPullRequests).mockResolvedValue({
    pullRequests: [pull],
    unread: ["pulls cut off"],
  });
  vi.mocked(readChecks).mockResolvedValue({
    checks: { check: "success" },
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
        checks: { check: "success" },
      },
    ]);
    expect(listCommits).toHaveBeenCalledWith(runner, ROOT, {
      main: "origin/main",
      since: "applied",
    });
    expect(readChanges).toHaveBeenCalledWith(runner, ROOT, commit);
    expect(touchesHostInput).toHaveBeenCalledWith(["x"]);
    expect(readPullRequests).toHaveBeenCalledWith(
      runner,
      ROOT,
      "corekraft/kore",
      "a",
    );
    expect(readChecks).toHaveBeenCalledWith(
      runner,
      ROOT,
      "corekraft/kore",
      "a",
    );
  });

  it("reads no pull request or check run for a commit that changes no host input, so the history stays under the API limit", async () => {
    vi.mocked(touchesHostInput).mockReturnValue(false);
    const [fact] = await read();
    expect(fact).toMatchObject({ unread: [], pullRequests: [], checks: {} });
    expect(readPullRequests).not.toHaveBeenCalled();
    expect(readChecks).not.toHaveBeenCalled();
  });

  it.each([
    ["the repository name", readRepositoryName],
    ["the commit list", listCommits],
    ["the changed paths", readChanges],
    ["the pull requests", readPullRequests],
    ["the check runs", readChecks],
  ])("returns no fact at all when reading %s fails", async (_what, reading) => {
    vi.mocked(reading).mockRejectedValue(new HostUpdateReadError("failed"));
    await expect(read()).rejects.toThrow(HostUpdateReadError);
  });
});
