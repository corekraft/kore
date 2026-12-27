import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fullRunListArgs,
  fullWorkflowPresent,
  gatherAppChecks,
  gatherChecks,
  ignoredVerdictLine,
  isLightPullRequest,
  JudgeError,
  lightHeadsOf,
  trustOf,
  verdictHeads,
  withLightReview,
  type PrView,
} from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { QueueError } from "./queue-error.js";
import { gh } from "./queue-gh.js";
import {
  checksOf,
  evidenceAt,
  fullRunsOf,
  judgeRead,
} from "./queue-judge-reads.js";

vi.mock("./queue-gh.js", () => ({ gh: vi.fn() }));
vi.mock("../judge/index.js", async (importOriginal) => ({
  JudgeError: (await importOriginal<typeof import("../judge/index.js")>())
    .JudgeError,
  verdictHeads: vi.fn(),
  fullRunListArgs: (repo: string) => ["run", "list", "--repo", repo],
  fullWorkflowPresent: vi.fn(),
  gatherAppChecks: vi.fn(),
  gatherChecks: vi.fn(),
  ignoredVerdictLine: vi.fn(),
  isLightPullRequest: vi.fn(),
  lightHeadsOf: vi.fn(),
  trustOf: vi.fn(),
  withLightReview: vi.fn(),
}));

const HEAD = "a".repeat(40);
const OLDER = "c".repeat(40);
const MIDDLE = "d".repeat(40);
const PULL = { pr: 7, head: HEAD, base: "main" };
const repoAt = {
  context: contextWith({ runner: { run: vi.fn() } }),
  repo: "o/r",
  root: "/repo",
  carryOn: false,
};
const CARRYING = { ...repoAt, carryOn: true };
const COMMITS = "repos/o/r/pulls/7/commits?per_page=100";
const status = (sha: string) => `repos/o/r/commits/${sha}/status`;
const commits = (...shas: string[]) =>
  JSON.stringify(shas.map((sha) => ({ sha })));
const state = (value: string) =>
  JSON.stringify({ statuses: [{ context: "kore/evidence", state: value }] });
const NONE = JSON.stringify({ statuses: [] });
const RUN = {
  databaseId: 9,
  headSha: HEAD,
  status: "in_progress",
  url: "https://github.com/o/r/actions/runs/9",
};

function answersBy(answers: Record<string, string>): void {
  vi.mocked(gh).mockImplementation((_context, args) =>
    Promise.resolve(answers[args[1] ?? ""] ?? NONE),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("evidenceAt names the head only when its kore/evidence status succeeded", () => {
  it("reads the commit status of the head from GitHub", async () => {
    answersBy({ [status(HEAD)]: state("success") });
    await evidenceAt(repoAt, PULL);
    expect(gh).toHaveBeenCalledWith(
      repoAt.context,
      ["api", status(HEAD)],
      "/repo",
    );
  });

  it("names the head when its kore/evidence status succeeded", async () => {
    answersBy({ [status(HEAD)]: state("success") });
    expect(await evidenceAt(repoAt, PULL)).toBe(HEAD);
  });

  it("names no evidence when its kore/evidence status failed", async () => {
    answersBy({ [status(HEAD)]: state("failure") });
    expect(await evidenceAt(repoAt, PULL)).toBeUndefined();
  });

  it("names no evidence when the head has no kore/evidence status", async () => {
    answersBy({});
    expect(await evidenceAt(repoAt, PULL)).toBeUndefined();
  });

  it("refuses an unreadable commit status, naming the head and the rerun", async () => {
    answersBy({ [status(HEAD)]: "<html>not json</html>" });
    await expect(evidenceAt(repoAt, PULL)).rejects.toThrow(
      `unreadable commit status for ${HEAD.slice(0, 7)}; rerun the command.`,
    );
  });
});

describe("evidenceAt counts an earlier head's status when verdict-carry carries it", () => {
  it("counts the status on an earlier head that a clean merge of main carries to the head", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLDER]);
    answersBy({
      [COMMITS]: commits(OLDER, HEAD),
      [status(OLDER)]: state("success"),
    });
    expect(await evidenceAt(CARRYING, PULL)).toBe(HEAD);
  });

  it("asks verdict-carry about the PR's base and its earlier commits, newest first", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD]);
    answersBy({ [COMMITS]: commits(OLDER, MIDDLE, HEAD) });
    await evidenceAt(CARRYING, PULL);
    expect(verdictHeads).toHaveBeenCalledWith(
      CARRYING.context.deps.runner,
      expect.objectContaining({ base: "main", earlierHeads: [MIDDLE, OLDER] }),
    );
  });

  it("names no evidence, and reads no commit list, when verdict-carry is off", async () => {
    answersBy({
      [COMMITS]: commits(OLDER, HEAD),
      [status(OLDER)]: state("success"),
    });
    expect(await evidenceAt(repoAt, PULL)).toBeUndefined();
    expect(gh).toHaveBeenCalledTimes(1);
  });

  it("lets the newest earlier status decide, so a failure on a newer head blocks an older success", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, MIDDLE, OLDER]);
    answersBy({
      [COMMITS]: commits(OLDER, MIDDLE, HEAD),
      [status(MIDDLE)]: state("failure"),
      [status(OLDER)]: state("success"),
    });
    expect(await evidenceAt(CARRYING, PULL)).toBeUndefined();
  });

  it("names no evidence on an earlier head that no clean merge of main carries", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD]);
    answersBy({
      [COMMITS]: commits(OLDER, HEAD),
      [status(OLDER)]: state("success"),
    });
    expect(await evidenceAt(CARRYING, PULL)).toBeUndefined();
  });

  it("names no evidence when the commit list is a page that does not reach the head, and reads no earlier status", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OLDER]);
    answersBy({
      [COMMITS]: commits(OLDER, MIDDLE),
      [status(OLDER)]: state("success"),
    });
    expect(await evidenceAt(CARRYING, PULL)).toBeUndefined();
    expect(verdictHeads).not.toHaveBeenCalled();
    expect(gh).not.toHaveBeenCalledWith(
      CARRYING.context,
      ["api", status(OLDER)],
      "/repo",
    );
  });
});

describe("fullRunsOf lists the full runs with the arguments the coverage check uses", () => {
  it("lists the full runs of a platform repository with the coverage check's arguments", async () => {
    vi.mocked(gh).mockResolvedValue(JSON.stringify([RUN]));
    expect(await fullRunsOf(repoAt.context, "o/r", "/repo", false)).toEqual([
      RUN,
    ]);
    expect(gh).toHaveBeenCalledWith(
      repoAt.context,
      fullRunListArgs("o/r"),
      "/repo",
    );
  });

  it("does not ask whether full.yml is present on a platform repository", async () => {
    vi.mocked(gh).mockResolvedValue("[]");
    await fullRunsOf(repoAt.context, "o/r", "/repo", false);
    expect(fullWorkflowPresent).not.toHaveBeenCalled();
  });

  it("lists no runs and makes no list call on an app repository with no full.yml on its default branch", async () => {
    vi.mocked(fullWorkflowPresent).mockResolvedValue(false);
    expect(await fullRunsOf(repoAt.context, "o/r", "/repo", true)).toEqual([]);
    expect(gh).not.toHaveBeenCalled();
  });

  it("lists the full runs of an app repository with full.yml on its default branch", async () => {
    vi.mocked(fullWorkflowPresent).mockResolvedValue(true);
    vi.mocked(gh).mockResolvedValue(JSON.stringify([RUN]));
    expect(await fullRunsOf(repoAt.context, "o/r", "/repo", true)).toEqual([
      RUN,
    ]);
  });

  it("keeps only the rows of the list that are objects", async () => {
    vi.mocked(gh).mockResolvedValue(JSON.stringify([RUN, 3, null]));
    expect(await fullRunsOf(repoAt.context, "o/r", "/repo", false)).toEqual([
      RUN,
    ]);
  });

  it("refuses an unreadable run list, naming the gh command to run by hand", async () => {
    vi.mocked(gh).mockResolvedValue("<html>not json</html>");
    await expect(
      fullRunsOf(repoAt.context, "o/r", "/repo", false),
    ).rejects.toThrow(
      "gh returned an unreadable run list: run `gh run list --repo o/r` by hand to see what it printed, then rerun the command.",
    );
  });

  it("refuses a run list that is not a JSON array, naming the gh command to run by hand", async () => {
    vi.mocked(gh).mockResolvedValue('{"runs": []}');
    await expect(
      fullRunsOf(repoAt.context, "o/r", "/repo", false),
    ).rejects.toThrow("run `gh run list --repo o/r` by hand");
  });
});

describe("checksOf reads the checks of a pull request, and gives a light one the owner trust", () => {
  const VIEW = { headSha: HEAD, comments: [] } as unknown as PrView;
  const TARGET = { repo: "o/r", pr: 7 };
  const CHECKS = { ci: { result: "pass" } } as never;
  const LEFT =
    "Left out 1 comment on PR #7 that holds a verdict, because its author is not trusted (marker-known-authors).";
  const scopeOf = (app: boolean) => {
    const stderr = vi.fn<(text: string) => void>();
    const context = contextWith({ runner: { run: vi.fn() }, stderr });
    return { scope: { context, root: "/repo", mode: { app } }, stderr };
  };

  it("gives a pull request that is not light no trust and hands its checks to withLightReview as not light", async () => {
    const { scope } = scopeOf(false);
    vi.mocked(gatherChecks).mockResolvedValue(CHECKS);
    vi.mocked(isLightPullRequest).mockResolvedValue(false);
    vi.mocked(withLightReview).mockImplementation((checks) => checks);

    expect(await checksOf(scope, TARGET, VIEW, ["bot"])).toBe(CHECKS);
    expect(withLightReview).toHaveBeenCalledWith(
      CHECKS,
      VIEW,
      false,
      [HEAD],
      undefined,
    );
    expect(trustOf).not.toHaveBeenCalled();
  });

  it("gives a light pull request the owner trust and prints its left-out verdict notice once", async () => {
    const { scope, stderr } = scopeOf(false);
    vi.mocked(gatherChecks).mockResolvedValue(CHECKS);
    vi.mocked(isLightPullRequest).mockResolvedValue(true);
    vi.mocked(lightHeadsOf).mockResolvedValue([HEAD]);
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });
    vi.mocked(ignoredVerdictLine).mockReturnValue(LEFT);
    vi.mocked(withLightReview).mockImplementation((checks) => checks);

    await checksOf(scope, TARGET, VIEW, ["bot"]);

    expect(withLightReview).toHaveBeenCalledWith(CHECKS, VIEW, true, [HEAD], {
      owner: "junners",
    });
    expect(stderr).toHaveBeenCalledExactlyOnceWith(`${LEFT}\n`);
  });

  it("prints no notice when the trust leaves no verdict out", async () => {
    const { scope, stderr } = scopeOf(false);
    vi.mocked(gatherChecks).mockResolvedValue(CHECKS);
    vi.mocked(isLightPullRequest).mockResolvedValue(true);
    vi.mocked(lightHeadsOf).mockResolvedValue([HEAD]);
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });
    vi.mocked(ignoredVerdictLine).mockReturnValue(undefined);
    vi.mocked(withLightReview).mockImplementation((checks) => checks);

    await checksOf(scope, TARGET, VIEW, ["bot"]);

    expect(stderr).not.toHaveBeenCalled();
  });

  it("returns the app checks of an app repository, and reads no light path", async () => {
    const { scope } = scopeOf(true);
    vi.mocked(gatherAppChecks).mockResolvedValue({
      checks: CHECKS,
      unverified: [],
    });

    expect(await checksOf(scope, TARGET, VIEW, [])).toBe(CHECKS);
    expect(isLightPullRequest).not.toHaveBeenCalled();
  });
});

describe("judgeRead turns a judge error into a queue error", () => {
  it("returns the value the read gives", async () => {
    expect(await judgeRead(async () => 7)).toBe(7);
  });

  it("turns a judge error into a queue error with the same message", async () => {
    const read = async () => {
      throw new JudgeError("the harness config names no valid owner");
    };
    await expect(judgeRead(read)).rejects.toBeInstanceOf(QueueError);
    await expect(judgeRead(read)).rejects.toThrow(
      "the harness config names no valid owner",
    );
  });

  it("rethrows any other error unchanged", async () => {
    const failure = new Error("network down");
    await expect(
      judgeRead(async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
  });
});
