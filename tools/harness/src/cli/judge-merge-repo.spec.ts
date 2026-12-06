import { beforeEach, describe, expect, it, vi } from "vitest";
import { summary } from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { CLOCK, reportOf, ROOT } from "./judge-command-support.js";
import { mergeCommands } from "./judge-merge-commands.js";
import {
  checkedPrecheck,
  record,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  summary: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));
vi.mock("./judge-target.js", () => ({
  appModeOf: vi.fn(),
}));

const UNDERCURRENT = "corekraft/undercurrent";
const KORE = "corekraft/kore";

function contextOf(options: Record<string, string>) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const run = vi.fn((_command: string, _args: string[], _options: object) =>
    Promise.resolve({ code: 0, stdout: "", stderr: "" }),
  );
  const context = contextWith(
    {
      root: vi.fn().mockResolvedValue(ROOT),
      runner: { run },
      clock: CLOCK,
      stdout,
      stderr,
    },
    options,
    false,
    "42",
  );
  return { context, run, stdout, stderr };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
});

describe("harness judge merge --repo merges a named repository in app mode", () => {
  beforeEach(() => {
    vi.mocked(repoOf).mockResolvedValue(UNDERCURRENT);
    vi.mocked(appModeOf).mockResolvedValue(true);
  });

  it("runs the checked precheck in app mode and squash-merges the verified head with --repo", async () => {
    const { context, run, stdout } = contextOf({
      repo: UNDERCURRENT,
      reviewer: "bot",
    });
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(checkedPrecheck).toHaveBeenCalledWith(
      context,
      ROOT,
      UNDERCURRENT,
      42,
      ["bot"],
      true,
    );
    expect(run.mock.calls.filter(([c]) => c === "gh")).toEqual([
      [
        "gh",
        [
          "pr",
          "merge",
          "42",
          "--repo",
          UNDERCURRENT,
          "--squash",
          "--match-head-commit",
          "abc1234",
        ],
        { cwd: ROOT },
      ],
    ]);
    expect(stdout).toHaveBeenCalledWith("PR #42: squash-merged at abc1234\n");
  });

  it("appends no ledger event in app mode", async () => {
    const { context } = contextOf({ repo: UNDERCURRENT, reviewer: "bot" });
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    await mergeCommands.merge?.run(context);
    expect(record).not.toHaveBeenCalled();
  });

  it("merges nothing when the named repository's precheck does not pass", async () => {
    const { context, run, stderr } = contextOf({
      repo: UNDERCURRENT,
      reviewer: "bot",
    });
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ ok: false }));
    vi.mocked(summary).mockReturnValue("SUMMARY");

    expect(await mergeCommands.merge?.run(context)).toBe(1);
    expect(run.mock.calls.filter(([c]) => c === "gh")).toEqual([]);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "PR #42 was not merged: the precheck did not pass.",
      ),
    );
  });
});

describe("harness judge merge --repo naming origin is a platform merge", () => {
  it("runs the precheck without the app flag and records the verdict", async () => {
    vi.mocked(repoOf).mockResolvedValue(KORE);
    vi.mocked(appModeOf).mockResolvedValue(false);
    const { context } = contextOf({ repo: KORE, reviewer: "bot" });
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(checkedPrecheck).toHaveBeenCalledWith(context, ROOT, KORE, 42, [
      "bot",
    ]);
    expect(record).toHaveBeenCalledWith(context, reportOf());
  });
});
