import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseDeclaration, type Pattern } from "../judge/index.js";
import type { CommandContext, Runner, RunResult } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { readTwoWayDoors, REVERTS_FROM } from "./flow-ladder-two-way.js";
import {
  RECORDED_COMMITS,
  RECORDED_MERGED,
} from "./flow-ladder-two-way.fixtures.js";

// The judge's declaration parser is another domain's public surface, so it is stubbed (ADR 0098): these specs test which gh calls the reader makes and how it maps the recorded answers.
vi.mock("../judge/index.js", () => ({ parseDeclaration: vi.fn() }));

const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: "" });
const failed = (stderr: string): RunResult => ({ code: 1, stdout: "", stderr });
const undeclared = { ok: false as const, reason: "no safety pattern" };
const declared = (pattern: Pattern) => ({
  ok: true as const,
  pattern,
  idea: undefined,
  expandStep: undefined,
});

/** The gh answers: the merged listing for `gh pr list`, and each commits page by its page number. The calls it answers are recorded in `calls`. */
function runnerWith(
  merged: RunResult,
  commitPage: (page: number) => RunResult = () => ok(JSON.stringify([])),
): Runner & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  const run = (command: string, args: readonly string[]) => {
    calls.push([command, args]);
    if (args[0] === "pr") {
      return Promise.resolve(merged);
    }
    const page = Number(/[?&]page=(\d+)/.exec(args.at(-1) ?? "")?.[1]);
    return Promise.resolve(commitPage(page));
  };
  return { run, calls } as unknown as Runner & { calls: unknown[][] };
}

const contextOf = (runner: Runner) => contextWith({ runner }) as CommandContext;

/** The recorded merged listing, as gh prints it. */
const RECORDED_LISTING = ok(JSON.stringify(RECORDED_MERGED));

/** The recorded commits page, as the commits API prints it. */
const commitsOf = (entries: readonly unknown[]) => ok(JSON.stringify(entries));

/** The merged listing command, as the owner runs it by hand (the reader's own arguments). */
const LISTING =
  "gh pr list --repo corekraft/kore --state merged --limit 5000 --json number,mergedAt,mergeCommit,body";
/** The commits page 1 command, quoted so a shell takes its `?` and `&` as text. */
const COMMITS =
  "gh api --method GET 'repos/corekraft/kore/commits?sha=main&since=2026-11-08T00:00:00Z&per_page=100&page=1'";
/** The next step every JSON refusal names. */
const NEXT_STEP =
  "Run that command by hand to see its output; if gh changed its format, update listOf in tools/harness/src/cli/flow-ladder-two-way.ts, then rerun.";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(parseDeclaration).mockReturnValue(undeclared);
});

describe("the merged pull requests the two-way door share reads (#2187)", () => {
  it("reads each merged pull request's number, merge time, merge commit, and the pattern its body declares, as the judge reads it", async () => {
    vi.mocked(parseDeclaration)
      .mockReturnValueOnce(declared("no-behaviour-change"))
      .mockReturnValueOnce(declared("feature-flagged"))
      .mockReturnValueOnce(undeclared)
      .mockReturnValueOnce({
        ok: false,
        reason: "Unknown safety pattern",
      });
    const read = await readTwoWayDoors(contextOf(runnerWith(RECORDED_LISTING)));

    expect(read).toEqual({
      changes: [
        {
          number: 2653,
          mergedAt: new Date("2026-11-30T04:43:07Z"),
          mergeCommit: RECORDED_MERGED[0]?.mergeCommit.oid,
          safetyPattern: "no-behaviour-change",
        },
        {
          number: 2642,
          mergedAt: new Date(RECORDED_MERGED[1]?.mergedAt ?? ""),
          mergeCommit: RECORDED_MERGED[1]?.mergeCommit.oid,
          safetyPattern: "feature-flagged",
        },
        {
          number: 2557,
          mergedAt: new Date(RECORDED_MERGED[2]?.mergedAt ?? ""),
          mergeCommit: RECORDED_MERGED[2]?.mergeCommit.oid,
          safetyPattern: undefined,
        },
        {
          number: 1873,
          mergedAt: new Date(RECORDED_MERGED[3]?.mergedAt ?? ""),
          mergeCommit: RECORDED_MERGED[3]?.mergeCommit.oid,
          safetyPattern: undefined,
        },
      ],
      commits: [],
    });
    expect(parseDeclaration).toHaveBeenCalledWith(RECORDED_MERGED[0]?.body);
  });
});

describe("the merged listing's refusals (#2187)", () => {
  it("refuses a listing at the most one listing reads, so the share would not miss merges", async () => {
    const full = Array.from({ length: 5000 }, (_, index) => ({
      number: index + 1,
      mergedAt: "2026-11-09T10:00:00Z",
      mergeCommit: { oid: "a".repeat(40) },
      body: "",
    }));
    const read = await readTwoWayDoors(
      contextOf(runnerWith(ok(JSON.stringify(full)))),
    );

    expect(read).toEqual({
      error: expect.stringContaining(
        "gh pr list returned 5000 merged pull requests",
      ),
    });
    expect(read).toEqual({
      error: expect.stringContaining("Raise MERGED_LIMIT"),
    });
  });

  it("refuses when gh cannot list the merged pull requests, naming its cause and the fix", async () => {
    const read = await readTwoWayDoors(
      contextOf(runnerWith(failed("HTTP 401: Bad credentials"))),
    );

    expect(read).toEqual({
      error: expect.stringContaining("HTTP 401: Bad credentials"),
    });
    expect(read).toEqual({
      error: expect.stringContaining("gh auth status"),
    });
  });

  it("refuses a merged listing that is not a JSON list, naming the gh command to run by hand", async () => {
    const read = await readTwoWayDoors(
      contextOf(runnerWith(ok('{"message":"not a list"}'))),
    );

    expect(read).toEqual({
      error: `${LISTING} printed JSON that is not a list. ${NEXT_STEP}`,
    });
  });

  it("refuses a merged listing that is not JSON at all, naming the gh command to run by hand", async () => {
    const read = await readTwoWayDoors(
      contextOf(runnerWith(ok("Warning: a new gh release is out"))),
    );

    expect(read).toEqual({
      error: `${LISTING} printed no JSON. ${NEXT_STEP}`,
    });
  });
});

describe("main's commits the reverts are read from (#2187)", () => {
  it("reads main's commits from 2026-11-08 and stops at the first short page", async () => {
    const runner = runnerWith(ok("[]"), () => commitsOf(RECORDED_COMMITS));

    const read = await readTwoWayDoors(contextOf(runner));

    expect(REVERTS_FROM).toBe("2026-11-08");
    expect(runner.calls).toHaveLength(2);
    expect(runner.calls[1]).toEqual([
      "gh",
      [
        "api",
        "--method",
        "GET",
        "repos/corekraft/kore/commits?sha=main&since=2026-11-08T00:00:00Z&per_page=100&page=1",
      ],
    ]);
    expect(read).toMatchObject({
      commits: RECORDED_COMMITS.map((commit) => ({
        sha: commit.sha,
        at: commit.commit.committer.date,
        message: commit.commit.message,
      })),
    });
  });

  it("reads the next page while the one before it is full", async () => {
    const full = Array.from({ length: 100 }, (_, index) => ({
      sha: index.toString(16).padStart(40, "c"),
      commit: {
        message: "chore: a commit",
        committer: { date: "2026-11-20T10:00:00Z" },
      },
    }));
    const runner = runnerWith(ok("[]"), (page) =>
      commitsOf(page === 1 ? full : RECORDED_COMMITS),
    );

    const read = await readTwoWayDoors(contextOf(runner));

    expect(runner.calls).toHaveLength(3);
    expect(read).toHaveProperty("commits.length", 103);
  });

  it("refuses when the commits run past the pages it reads, so no revert is missed silently", async () => {
    const full = Array.from({ length: 100 }, () => ({
      sha: "d".repeat(40),
      commit: {
        message: "chore: a commit",
        committer: { date: "2026-11-20T10:00:00Z" },
      },
    }));
    const read = await readTwoWayDoors(
      contextOf(runnerWith(ok("[]"), () => commitsOf(full))),
    );

    expect(read).toEqual({
      error: expect.stringContaining("Raise COMMIT_PAGES"),
    });
  });

  it("refuses a commits page that is not JSON, naming the gh command to run by hand", async () => {
    const read = await readTwoWayDoors(
      contextOf(runnerWith(ok("[]"), () => ok("<html>rate limited</html>"))),
    );

    expect(read).toEqual({
      error: `${COMMITS} printed no JSON. ${NEXT_STEP}`,
    });
  });

  it("refuses when gh cannot read main's commits, naming its cause", async () => {
    const read = await readTwoWayDoors(
      contextOf(runnerWith(ok("[]"), () => failed("rate limit exceeded"))),
    );

    expect(read).toEqual({
      error: expect.stringContaining("rate limit exceeded"),
    });
  });
});
