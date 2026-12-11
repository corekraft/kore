import { beforeEach, describe, expect, it, vi } from "vitest";
import { approvalFor, approvalText, summary } from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { trailFor } from "./judge-verdict.js";
import {
  CLOCK,
  NOT_BEHIND_MAIN,
  reportOf,
  ROOT,
} from "./judge-command-support.js";
import { ownerLoginFor } from "./judge-owner.js";
import { mergeCommands } from "./judge-merge-commands.js";
import {
  checkedPrecheck,
  failed,
  prNumber,
  record,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  summary: vi.fn(),
  approvalFor: vi.fn(),
  approvalText: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({ ownerLoginFor: vi.fn() }));
vi.mock("./judge-verdict.js", () => ({
  trailFor: vi.fn(async () => ({ approvals: [], sendBacks: [] })),
  carryLines: vi.fn(() => ""),
  carryJson: vi.fn(() => ({})),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));
vi.mock("./judge-target.js", () => ({
  appModeOf: vi.fn(),
}));

const UNDERCURRENT = "corekraft/undercurrent";
const KORE = "corekraft/kore";
const UNDERCURRENT_COMPARE_CALL = [
  "gh",
  ["api", `repos/${UNDERCURRENT}/compare/main...abc1234`, "--jq", ".behind_by"],
  { cwd: ROOT },
];

beforeEach(() => {
  vi.mocked(trailFor).mockResolvedValue({
    approvals: [
      {
        kind: "judge",
        login: "kore-judge",
        commit: "abc1234",
        at: "2026-01-02T03:00:00Z",
      },
    ],
    sendBacks: [],
  });
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
  vi.mocked(approvalFor).mockReturnValue({
    kind: "judge",
    login: "kore-judge",
    commit: "abc1234",
    at: "2026-01-02T03:00:00Z",
  });
  vi.mocked(approvalText).mockReturnValue(
    "the judge approval by kore-judge at 2026-01-02T03:00:00Z",
  );
});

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
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(failed).mockReturnValue(1);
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
    run.mockResolvedValueOnce(NOT_BEHIND_MAIN);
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
      UNDERCURRENT_COMPARE_CALL,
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
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: squash-merged at abc1234 on the judge approval by kore-judge at 2026-01-02T03:00:00Z\n",
    );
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

describe("harness judge merge --repo prints the unverified items of an app merge", () => {
  beforeEach(() => {
    vi.mocked(repoOf).mockResolvedValue(UNDERCURRENT);
    vi.mocked(appModeOf).mockResolvedValue(true);
  });

  it("prints each unverified item on its own line in the text output, and still merges", async () => {
    const { context, run, stdout } = contextOf({
      repo: UNDERCURRENT,
      reviewer: "bot",
    });
    run.mockResolvedValueOnce(NOT_BEHIND_MAIN);
    vi.mocked(checkedPrecheck).mockResolvedValue(
      reportOf({ unverified: ["the full run is not green for abc1234"] }),
    );

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: squash-merged at abc1234 on the judge approval by kore-judge at 2026-01-02T03:00:00Z\nunverified: the full run is not green for abc1234; did not block the merge\n",
    );
  });
});

describe("harness judge merge --repo names the repository in its refusal hints", () => {
  it("tells the judge to fix the named repository and rerun with --repo, and never to send back", async () => {
    vi.mocked(repoOf).mockResolvedValue(UNDERCURRENT);
    vi.mocked(appModeOf).mockResolvedValue(true);
    const { context, stderr } = contextOf({
      repo: UNDERCURRENT,
      reviewer: "bot",
    });
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ ok: false }));

    await mergeCommands.merge?.run(context);
    const said = stderr.mock.calls.join("");
    expect(said).toContain(
      `Fix what it reports in ${UNDERCURRENT}, then rerun \`harness judge merge 42 --repo ${UNDERCURRENT}\`.`,
    );
    expect(said).not.toContain("send-back");
  });

  it("keeps the send-back hint for a platform refusal", async () => {
    vi.mocked(repoOf).mockResolvedValue(KORE);
    vi.mocked(appModeOf).mockResolvedValue(false);
    const { context, stderr } = contextOf({});
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ ok: false }));

    await mergeCommands.merge?.run(context);
    expect(stderr.mock.calls.join("")).toContain(
      "harness judge send-back 42 --reason <why> --category <category>",
    );
  });
});

describe("harness judge merge --repo naming origin is a platform merge", () => {
  it("runs the precheck without the app flag and records the verdict", async () => {
    vi.mocked(repoOf).mockResolvedValue(KORE);
    vi.mocked(appModeOf).mockResolvedValue(false);
    const { context, run } = contextOf({ repo: KORE, reviewer: "bot" });
    run.mockResolvedValueOnce(NOT_BEHIND_MAIN);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    expect(await mergeCommands.merge?.run(context)).toBe(0);
    expect(checkedPrecheck).toHaveBeenCalledWith(context, ROOT, KORE, 42, [
      "bot",
    ]);
    expect(record).toHaveBeenCalledWith(context, reportOf());
  });
});

describe("harness judge merge --repo asks the approval gate for another repository's head", () => {
  it("names --repo in the approve and merge commands the gate tells the judge to rerun", async () => {
    vi.mocked(repoOf).mockResolvedValue(UNDERCURRENT);
    vi.mocked(appModeOf).mockResolvedValue(true);
    const { context } = contextOf({ repo: UNDERCURRENT });
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());

    await mergeCommands.merge?.run(context);
    expect(approvalFor).toHaveBeenCalledWith(expect.anything(), "abc1234", 42, {
      merge: `harness judge merge 42 --repo ${UNDERCURRENT}`,
    });
  });
});
