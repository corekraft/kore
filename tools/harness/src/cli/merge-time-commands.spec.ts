import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ReadError,
  readMergeTimes,
  type MergeTimeRead,
} from "../merge-time/index.js";
import { JudgeError } from "../judge/index.js";
import { contextOf, REPO, ROOT } from "./judge-command-support.js";
import { repoOf } from "./judge-shared.js";
import {
  mergeTimeReportCommand,
  mergeTimeRequestsCommand,
} from "./merge-time-commands.js";

vi.mock("../merge-time/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../merge-time/index.js")>()),
  readMergeTimes: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  repoOf: vi.fn(),
}));

const PUSHED = "2027-01-02T08:00:00Z";
const at = (minutes: number) =>
  new Date(Date.parse(PUSHED) + minutes * 60_000).toISOString();

function readOf(minutes: number[], skipped = 0): MergeTimeRead {
  return {
    merges: minutes.map((minute, i) => ({
      number: i + 1,
      pushedAt: PUSHED,
      mergedAt: at(minute),
    })),
    skipped,
  };
}

beforeEach(() => {
  vi.mocked(repoOf).mockResolvedValue(REPO);
});

describe("harness merge-time report", () => {
  it("prints the middle and the slowest of 9 in 10 and exits 0", async () => {
    vi.mocked(readMergeTimes).mockResolvedValue(readOf([2, 4, 10]));
    const { context, stdout } = contextOf(undefined);
    expect(await mergeTimeReportCommand.run(context)).toBe(0);
    expect(readMergeTimes).toHaveBeenCalledWith(
      expect.anything(),
      ROOT,
      REPO,
      50,
    );
    expect(stdout).toHaveBeenCalledWith(
      "3 merged pull requests have a push time. Middle: 4.0 minutes from push to merge. Slowest of 9 in 10: 10.0 minutes.\n",
    );
  });

  it("says how many merges are not counted, and why", async () => {
    vi.mocked(readMergeTimes).mockResolvedValue(readOf([2, 4, 10], 2));
    const { context, stdout } = contextOf(undefined);
    expect(await mergeTimeReportCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      "3 merged pull requests have a push time, and 2 are not counted because their last commit has no check run with a start time, or has more than 100 checks. Middle: 4.0 minutes from push to merge. Slowest of 9 in 10: 10.0 minutes.\n",
    );
  });

  it("prints the counts, the two times and each merge's minutes as one JSON object", async () => {
    vi.mocked(readMergeTimes).mockResolvedValue(readOf([2, 4, 10]));
    const { context, stdout } = contextOf(undefined, {}, true);
    expect(await mergeTimeReportCommand.run(context)).toBe(0);
    expect(JSON.parse(String(stdout.mock.calls[0]?.[0]))).toEqual({
      counted: 3,
      skipped: 0,
      middleMinutes: 4,
      slowestOfNineInTenMinutes: 10,
      merges: [
        { number: 1, pushedAt: PUSHED, mergedAt: at(2), minutes: 2 },
        { number: 2, pushedAt: PUSHED, mergedAt: at(4), minutes: 4 },
        { number: 3, pushedAt: PUSHED, mergedAt: at(10), minutes: 10 },
      ],
    });
  });
});

describe("harness merge-time report refusals", () => {
  it("exits 1 and says there is no merge to time when GitHub lists none", async () => {
    vi.mocked(readMergeTimes).mockResolvedValue(readOf([]));
    const { context, stderr } = contextOf(undefined);
    expect(await mergeTimeReportCommand.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "GitHub lists no merged pull request, so there is no merge to time. Merge a pull request, then rerun `harness merge-time report`.\n",
    );
  });

  it("prints a repository that cannot be read as a JSON error and exits 1", async () => {
    vi.mocked(repoOf).mockRejectedValueOnce(
      new JudgeError("no repository is set for this checkout"),
    );
    const { context, stdout, stderr } = contextOf(undefined, {}, true);
    expect(await mergeTimeReportCommand.run(context)).toBe(1);
    expect(readMergeTimes).not.toHaveBeenCalled();
    expect(stdout).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith(
      `${JSON.stringify({ error: "no repository is set for this checkout" })}\nno repository is set for this checkout\n`,
    );
  });

  it("says how to check a skipped pull request when every merge is skipped", async () => {
    vi.mocked(readMergeTimes).mockResolvedValue(readOf([], 2));
    const { context, stderr } = contextOf(undefined);
    expect(await mergeTimeReportCommand.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "None of the 2 merged pull requests has a push time: each one's last commit has no check run with a start time, or has more than 100 checks. Check one with `gh pr checks <pr>`, or read more merges with `harness merge-time report --limit <n>` to find one that can be timed.\n",
    );
  });

  it("refuses a --limit above 100 with the range and exits 2", async () => {
    const { context, stderr } = contextOf(undefined, { limit: "200" });
    expect(await mergeTimeReportCommand.run(context)).toBe(2);
    expect(readMergeTimes).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith(
      '--limit takes a whole number from 1 to 100; it got "200". Rerun `harness merge-time report --limit 50`, or leave the flag out.\n',
    );
  });

  it("exits 1 and prints the gh error when GitHub cannot be read", async () => {
    vi.mocked(readMergeTimes).mockRejectedValue(
      new ReadError("gh could not read the merged pull requests: HTTP 401."),
    );
    const { context, stderr } = contextOf(undefined);
    expect(await mergeTimeReportCommand.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "gh could not read the merged pull requests: HTTP 401.\n",
    );
  });
});

const LOG_DIR = "/calls";
const NO_LOG_DIRECTORY =
  "No call log directory is set. Set KORE_GH_CALL_LOG to the directory that the gh wrapper writes, or pass --log <dir>, then rerun `harness merge-time requests`.\n";
const logAt = (minutes: number) =>
  [at(minutes), "reader", "-", "-", "pr view 1"].join("\t");

function logFiles(lines: string[]) {
  const files: Record<string, string> = {
    "2027-01-02.tsv": `${lines.join("\n")}\n`,
  };
  return {
    readdir: vi.fn(async () => Object.keys(files)),
    readFile: vi.fn(
      async (path: string) => files[path.split("/").at(-1) ?? ""] ?? "",
    ),
  };
}

function mergesAt(windows: Array<[number, number]>): MergeTimeRead {
  return {
    merges: windows.map(([pushed, merged], i) => ({
      number: i + 1,
      pushedAt: at(pushed),
      mergedAt: at(merged),
    })),
    skipped: 0,
  };
}

describe("harness merge-time requests", () => {
  it("prints the requests of each merge and their sum, and exits 0", async () => {
    vi.mocked(readMergeTimes).mockResolvedValue(
      mergesAt([
        [0, 10],
        [20, 30],
      ]),
    );
    const fs = logFiles([5, 6, 7, 25, 26, 50].map(logAt));
    const { context, stdout } = contextOf(undefined, { log: LOG_DIR }, false, {
      fs,
    });
    expect(await mergeTimeRequestsCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      "#1: 3 requests from push to merge\n#2: 2 requests from push to merge\nSum: 5 requests for 2 known merges.\n",
    );
  });

  it("says not known, and not zero, for a merge with no call in its window", async () => {
    vi.mocked(readMergeTimes).mockResolvedValue(
      mergesAt([
        [0, 10],
        [40, 50],
      ]),
    );
    const { context, stdout } = contextOf(undefined, { log: LOG_DIR }, false, {
      fs: logFiles([5, 6].map(logAt)),
    });
    expect(await mergeTimeRequestsCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      "#1: 2 requests from push to merge\n#2: not known: no call of the log falls from its push to its merge\nSum: 2 requests for 1 known merge. 1 merge is not known.\n",
    );
  });

  it("prints each merge's requests, null when not known, as one JSON object", async () => {
    vi.mocked(readMergeTimes).mockResolvedValue(
      mergesAt([
        [0, 10],
        [40, 50],
      ]),
    );
    const { context, stdout } = contextOf(undefined, { log: LOG_DIR }, true, {
      fs: logFiles([5, 6].map(logAt)),
    });
    expect(await mergeTimeRequestsCommand.run(context)).toBe(0);
    expect(JSON.parse(String(stdout.mock.calls[0]?.[0]))).toEqual({
      sum: 2,
      notKnown: 1,
      skipped: 0,
      malformed: 0,
      merges: [
        { number: 1, pushedAt: at(0), mergedAt: at(10), requests: 2 },
        { number: 2, pushedAt: at(40), mergedAt: at(50), requests: null },
      ],
    });
  });
});

describe("harness merge-time requests refusals and log settings", () => {
  it("reads the log that KORE_GH_CALL_LOG names when --log is not given", async () => {
    vi.mocked(readMergeTimes).mockResolvedValue(mergesAt([[0, 10]]));
    const fs = logFiles([5].map(logAt));
    const { context } = contextOf(undefined, {}, false, {
      fs,
      env: { KORE_GH_CALL_LOG: LOG_DIR },
    });
    expect(await mergeTimeRequestsCommand.run(context)).toBe(0);
    expect(fs.readdir).toHaveBeenCalledWith(LOG_DIR);
  });

  it("exits 1 and names the log setting when no log directory is set", async () => {
    const { context, stderr } = contextOf(undefined, {}, false, {
      fs: logFiles([]),
      env: {},
    });
    expect(await mergeTimeRequestsCommand.run(context)).toBe(1);
    expect(readMergeTimes).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith(NO_LOG_DIRECTORY);
  });

  it("exits 1 and names the log directory when it cannot be read", async () => {
    const fs = {
      readdir: vi.fn(async () => {
        throw new Error("ENOENT: no such file or directory");
      }),
      readFile: vi.fn(),
    };
    const { context, stderr } = contextOf(undefined, { log: LOG_DIR }, false, {
      fs,
    });
    expect(await mergeTimeRequestsCommand.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "cannot read the call log at `/calls`: ENOENT: no such file or directory.",
      ),
    );
  });

  it("says how to find a merge with a push time when every merge is skipped", async () => {
    vi.mocked(readMergeTimes).mockResolvedValue({ merges: [], skipped: 2 });
    const { context, stderr } = contextOf(undefined, { log: LOG_DIR }, false, {
      fs: logFiles([]),
    });
    expect(await mergeTimeRequestsCommand.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      "No merged pull request has a push time, so there are no requests to count. Run `harness merge-time report` to see which merges are skipped, then rerun `harness merge-time requests`.\n",
    );
  });

  it("refuses a --limit above 100 and names the requests command, with exit 2", async () => {
    const { context, stderr } = contextOf(
      undefined,
      { limit: "200", log: LOG_DIR },
      false,
      { fs: logFiles([]) },
    );
    expect(await mergeTimeRequestsCommand.run(context)).toBe(2);
    expect(readMergeTimes).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith(
      '--limit takes a whole number from 1 to 100; it got "200". Rerun `harness merge-time requests --limit 50`, or leave the flag out.\n',
    );
  });
});
