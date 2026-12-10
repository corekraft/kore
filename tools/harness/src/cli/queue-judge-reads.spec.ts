import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fullRunListArgs,
  fullWorkflowPresent,
  JudgeError,
} from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { QueueError } from "./queue-error.js";
import { gh } from "./queue-gh.js";
import { evidenceAt, fullRunsOf, judgeRead } from "./queue-judge-reads.js";

vi.mock("./queue-gh.js", () => ({ gh: vi.fn() }));
vi.mock("../judge/index.js", async (importOriginal) => ({
  JudgeError: (await importOriginal<typeof import("../judge/index.js")>())
    .JudgeError,
  fullRunListArgs: (repo: string) => ["run", "list", "--repo", repo],
  fullWorkflowPresent: vi.fn(),
}));

const HEAD = "a".repeat(40);
const repoAt = { context: contextWith({}), repo: "o/r", root: "/repo" };
const RUN = {
  databaseId: 9,
  headSha: HEAD,
  status: "in_progress",
  url: "https://github.com/o/r/actions/runs/9",
};

const statusAt = (state: string | undefined) =>
  JSON.stringify({
    state: "pending",
    statuses: state === undefined ? [] : [{ context: "kore/evidence", state }],
  });

beforeEach(() => {
  vi.resetAllMocks();
});

describe("evidenceAt names the head only when its kore/evidence status succeeded", () => {
  it("reads the commit status of the head from GitHub", async () => {
    vi.mocked(gh).mockResolvedValue(statusAt("success"));
    await evidenceAt(repoAt, HEAD);
    expect(gh).toHaveBeenCalledWith(
      repoAt.context,
      ["api", `repos/o/r/commits/${HEAD}/status`],
      "/repo",
    );
  });

  it("names the head when its kore/evidence status succeeded", async () => {
    vi.mocked(gh).mockResolvedValue(statusAt("success"));
    expect(await evidenceAt(repoAt, HEAD)).toBe(HEAD);
  });

  it("names no evidence when its kore/evidence status failed", async () => {
    vi.mocked(gh).mockResolvedValue(statusAt("failure"));
    expect(await evidenceAt(repoAt, HEAD)).toBeUndefined();
  });

  it("names no evidence when the head has no kore/evidence status", async () => {
    vi.mocked(gh).mockResolvedValue(statusAt(undefined));
    expect(await evidenceAt(repoAt, HEAD)).toBeUndefined();
  });

  it("refuses an unreadable commit status, naming the head and the rerun", async () => {
    vi.mocked(gh).mockResolvedValue("<html>not json</html>");
    await expect(evidenceAt(repoAt, HEAD)).rejects.toThrow(
      `unreadable commit status for ${HEAD.slice(0, 7)}; rerun the command.`,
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
