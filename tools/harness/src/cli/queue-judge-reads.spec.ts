import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fullRunListArgs,
  fullWorkflowPresent,
  JudgeError,
  verdictHeads,
} from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { QueueError } from "./queue-error.js";
import { gh } from "./queue-gh.js";
import { evidenceAt, fullRunsOf, judgeRead } from "./queue-judge-reads.js";

vi.mock("./queue-gh.js", () => ({ gh: vi.fn() }));
vi.mock("../judge/index.js", async (importOriginal) => ({
  JudgeError: (await importOriginal<typeof import("../judge/index.js")>())
    .JudgeError,
  verdictHeads: vi.fn(),
  fullRunListArgs: (repo: string) => ["run", "list", "--repo", repo],
  fullWorkflowPresent: vi.fn(),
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
