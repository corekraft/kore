import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ReadError,
  readMergeTimes,
  type MergeTimeRead,
} from "../merge-time/index.js";
import { JudgeError } from "../judge/index.js";
import { contextOf, REPO, ROOT } from "./judge-command-support.js";
import { repoOf } from "./judge-shared.js";
import { mergeTimeReportCommand } from "./merge-time-commands.js";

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
