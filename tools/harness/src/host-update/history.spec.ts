import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { JUDGE_APP } from "./allowlist.js";
import { HostUpdateReadError, readCommitFacts } from "./history.js";

const REPO = "corekraft/kore";
const ROOT = "/repo";

type Answer = Partial<RunResult>;

function runnerWith(given: Record<string, Answer>): Runner & {
  run: ReturnType<typeof vi.fn>;
} {
  const answers: Record<string, Answer> = {
    "gh repo view": { stdout: JSON.stringify({ nameWithOwner: REPO }) },
    "git diff-tree": { stdout: `${BASE_TASK}\n` },
    ...given,
  };
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    const key = [command, ...args].join(" ");
    const hit = Object.entries(answers).find(([prefix]) =>
      key.startsWith(prefix),
    );
    if (hit === undefined) {
      throw new Error(`unexpected call: ${key}`);
    }
    return { stdout: "", stderr: "", code: 0, ...hit[1] };
  });
  return { run } as unknown as Runner & { run: ReturnType<typeof vi.fn> };
}

const BASE_TASK = "infra/hosts/vps/roles/base/tasks/main.yaml";

const pulls = (items: unknown[]) => JSON.stringify(items);
const runs = (items: { name: string; conclusion: string | null }[]) =>
  JSON.stringify({ check_runs: items });

describe("readCommitFacts, which commits it reads", () => {
  it("reads main's first-parent commits from the applied commit, oldest first", async () => {
    const runner = runnerWith({
      "git rev-list --first-parent --reverse applied..origin/main": {
        stdout: "a\nb\n",
      },
      "gh api --method GET repos/corekraft/kore/commits/a/pulls": {
        stdout: "[]",
      },
      "gh api --method GET repos/corekraft/kore/commits/b/pulls": {
        stdout: "[]",
      },
      "gh api --method GET repos/corekraft/kore/commits/a/check-runs": {
        stdout: runs([]),
      },
      "gh api --method GET repos/corekraft/kore/commits/b/check-runs": {
        stdout: runs([]),
      },
    });
    const facts = await readCommitFacts(runner, ROOT, {
      main: "origin/main",
      since: "applied",
    });
    expect(facts.map((f) => f.sha)).toEqual(["a", "b"]);
  });

  it("reads the whole first-parent history of main when no applied commit is given", async () => {
    const runner = runnerWith({
      "git rev-list --first-parent --reverse origin/main": { stdout: "root\n" },
      "gh api --method GET repos/corekraft/kore/commits/root/pulls": {
        stdout: "[]",
      },
      "gh api --method GET repos/corekraft/kore/commits/root/check-runs": {
        stdout: runs([]),
      },
    });
    const facts = await readCommitFacts(runner, ROOT, { main: "origin/main" });
    expect(facts.map((f) => f.sha)).toEqual(["root"]);
    expect(runner.run).toHaveBeenCalledWith(
      "git",
      ["rev-list", "--first-parent", "--reverse", "origin/main"],
      expect.objectContaining({ cwd: ROOT }),
    );
  });
});

describe("readCommitFacts, the facts it reads for each commit", () => {
  it("reads the changed paths of each commit against its first parent, root commits included", async () => {
    const runner = runnerWith({
      "git rev-list": { stdout: "a\n" },
      "git diff-tree": {
        stdout:
          "infra/hosts/vps/site.yaml\ninfra/hosts/vps/roles/base/tasks/main.yaml\n",
      },
      "gh api --method GET repos/corekraft/kore/commits/a/pulls": {
        stdout: "[]",
      },
      "gh api --method GET repos/corekraft/kore/commits/a/check-runs": {
        stdout: runs([]),
      },
    });
    const [fact] = await readCommitFacts(runner, ROOT, { main: "origin/main" });
    expect(fact?.paths).toEqual([
      "infra/hosts/vps/site.yaml",
      "infra/hosts/vps/roles/base/tasks/main.yaml",
    ]);
    expect(runner.run).toHaveBeenCalledWith(
      "git",
      [
        "diff-tree",
        "--root",
        "--no-commit-id",
        "--name-only",
        "-r",
        "-m",
        "--first-parent",
        "a",
      ],
      expect.objectContaining({ cwd: ROOT }),
    );
  });
});

describe("readCommitFacts, the pull requests and check runs of each commit", () => {
  it("reads the pull requests associated with a commit, with their base and merge commit", async () => {
    const runner = runnerWith({
      "git rev-list": { stdout: "a\n" },
      "gh api --method GET repos/corekraft/kore/commits/a/pulls": {
        stdout: pulls([
          { number: 7, base: { ref: "release" }, merge_commit_sha: "z" },
        ]),
      },
      "gh api --method GET repos/corekraft/kore/commits/a/check-runs": {
        stdout: runs([]),
      },
    });
    const [fact] = await readCommitFacts(runner, ROOT, { main: "origin/main" });
    expect(fact?.pullRequests).toStrictEqual([
      { base: "release", mergeCommitSha: "z", mergedBy: undefined },
    ]);
  });

  it("reads the merger of a pull request merged into main from the pull request itself, since the commit's list omits it", async () => {
    const runner = runnerWith({
      "git rev-list": { stdout: "a\n" },
      "gh api --method GET repos/corekraft/kore/commits/a/pulls": {
        stdout: pulls([
          {
            number: 4008,
            base: { ref: "main" },
            merge_commit_sha: "a",
            merged_by: null,
          },
        ]),
      },
      "gh api --method GET repos/corekraft/kore/pulls/4008": {
        stdout: JSON.stringify({ merged_by: { login: JUDGE_APP } }),
      },
      "gh api --method GET repos/corekraft/kore/commits/a/check-runs": {
        stdout: runs([]),
      },
    });
    const [fact] = await readCommitFacts(runner, ROOT, { main: "origin/main" });
    expect(fact?.pullRequests).toStrictEqual([
      { base: "main", mergeCommitSha: "a", mergedBy: JUDGE_APP },
    ]);
  });

  it("refuses when gh cannot read the merger of a pull request merged into main", async () => {
    const runner = runnerWith({
      "git rev-list": { stdout: "a\n" },
      "gh api --method GET repos/corekraft/kore/commits/a/pulls": {
        stdout: pulls([
          { number: 9, base: { ref: "main" }, merge_commit_sha: "a" },
        ]),
      },
      "gh api --method GET repos/corekraft/kore/pulls/9": {
        code: 1,
        stderr: "HTTP 502",
      },
    });
    await expect(
      readCommitFacts(runner, ROOT, { main: "origin/main" }),
    ).rejects.toThrow(/could not read pull request 9: HTTP 502/);
  });
});

describe("readCommitFacts, check runs of a commit", () => {
  it("reads the latest check runs of a commit by name, and an unfinished run as pending", async () => {
    const runner = runnerWith({
      "git rev-list": { stdout: "a\n" },
      "gh api --method GET repos/corekraft/kore/commits/a/pulls": {
        stdout: "[]",
      },
      "gh api --method GET repos/corekraft/kore/commits/a/check-runs": {
        stdout: runs([
          { name: "check", conclusion: "success" },
          { name: "full", conclusion: null },
        ]),
      },
    });
    const [fact] = await readCommitFacts(runner, ROOT, { main: "origin/main" });
    expect(fact?.checks).toStrictEqual({ check: "success", full: "pending" });
    expect(runner.run).toHaveBeenCalledWith(
      "gh",
      [
        "api",
        "--method",
        "GET",
        "repos/corekraft/kore/commits/a/check-runs?filter=latest&per_page=100",
      ],
      expect.objectContaining({ cwd: ROOT }),
    );
  });
});

describe("readCommitFacts, read-only", () => {
  it("runs only read-only git and gh calls, never a push, a fetch or a host command", async () => {
    const runner = runnerWith({
      "git rev-list": { stdout: "a\n" },
      "gh api --method GET repos/corekraft/kore/commits/a/pulls": {
        stdout: "[]",
      },
      "gh api --method GET repos/corekraft/kore/commits/a/check-runs": {
        stdout: runs([]),
      },
    });
    await readCommitFacts(runner, ROOT, { main: "origin/main" });
    for (const [command, args] of runner.run.mock.calls as [
      string,
      string[],
    ][]) {
      if (command === "git") {
        expect(["rev-list", "diff-tree"]).toContain(args[0]);
      } else {
        expect(command).toBe("gh");
        expect(
          args[0] === "repo" ? args.slice(0, 2) : args.slice(0, 3),
        ).toEqual(
          args[0] === "repo" ? ["repo", "view"] : ["api", "--method", "GET"],
        );
      }
    }
  });
});

describe("readCommitFacts, commits that change no host input", () => {
  it("reads no pull request or check run for a commit that changes no host input, so the history stays under the API limit", async () => {
    const runner = runnerWith({
      "git rev-list": { stdout: "docs\n" },
      "git diff-tree": { stdout: "docs/index.md\n" },
    });
    const [fact] = await readCommitFacts(runner, ROOT, { main: "origin/main" });
    expect(fact).toStrictEqual({
      sha: "docs",
      paths: ["docs/index.md"],
      pullRequests: [],
      checks: {},
    });
    const gh = runner.run.mock.calls.filter(([command]) => command === "gh");
    expect(gh.map(([, args]) => (args as string[])[0])).toEqual(["repo"]);
  });
});

describe("readCommitFacts, refusing a failed read", () => {
  it("refuses with the ref it could not read when the range is unknown", async () => {
    const runner = runnerWith({
      "git rev-list": { code: 128, stderr: "fatal: bad revision 'gone'" },
    });
    await expect(
      readCommitFacts(runner, ROOT, { main: "origin/main", since: "gone" }),
    ).rejects.toThrow(HostUpdateReadError);
    await expect(
      readCommitFacts(runner, ROOT, { main: "origin/main", since: "gone" }),
    ).rejects.toThrow(/could not read the commits of origin\/main since gone/);
  });

  it("refuses when gh cannot name the repository, rather than reading a guessed one", async () => {
    const runner = runnerWith({
      "gh repo view": { code: 1, stderr: "no git remote" },
    });
    await expect(
      readCommitFacts(runner, ROOT, { main: "origin/main" }),
    ).rejects.toThrow(/could not name the repository: no git remote/);
  });

  it("refuses when gh cannot read a commit's pull requests, naming the commit", async () => {
    const runner = runnerWith({
      "git rev-list": { stdout: "a\n" },
      "gh api --method GET repos/corekraft/kore/commits/a/pulls": {
        code: 1,
        stderr: "HTTP 503",
      },
    });
    await expect(
      readCommitFacts(runner, ROOT, { main: "origin/main" }),
    ).rejects.toThrow(/could not read the pull requests of commit a: HTTP 503/);
  });

  it("refuses an unreadable check-run answer rather than reading it as green", async () => {
    const runner = runnerWith({
      "git rev-list": { stdout: "a\n" },
      "gh api --method GET repos/corekraft/kore/commits/a/pulls": {
        stdout: "[]",
      },
      "gh api --method GET repos/corekraft/kore/commits/a/check-runs": {
        stdout: "not json",
      },
    });
    await expect(
      readCommitFacts(runner, ROOT, { main: "origin/main" }),
    ).rejects.toThrow(/unreadable answer for the check runs of commit a/);
  });
});
