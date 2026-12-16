import { describe, expect, it, vi } from "vitest";
import { hasJudgeApproval, JudgeError, summary } from "../judge/index.js";
import { assertLightJudge } from "./judge-approve-light.js";
import {
  checkedPrecheck,
  failed,
  prNumber,
  record,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";
import { approveCommands } from "./judge-approve-command.js";
import {
  contextOf,
  JUDGE_ENV,
  OK,
  REPO,
  reportOf,
  ROOT,
} from "./judge-command-support.js";

vi.mock("./judge-approve-light.js", () => ({ assertLightJudge: vi.fn() }));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(async () => "junners"),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  summary: vi.fn(),
  authoredOf: vi.fn(async () => ({ reviews: [], comments: [] })),
  carriedTrailOf: vi.fn(async () => ({ approvals: [], sendBacks: [] })),
  hasJudgeApproval: vi.fn(() => false),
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

const reviewOf = (login: string, state = "APPROVED", oid = "abc1234") => ({
  author: { login },
  state,
  commit: { oid },
  body: "sender: judge kore-judge (judge approve)",
});
type Review = ReturnType<typeof reviewOf>;

const viewJson = (
  over: { author?: string; head?: string; reviews?: Review[] } = {},
): string =>
  JSON.stringify({
    author: { login: over.author ?? "app/kore-writer" },
    headRefOid: over.head ?? "abc1234",
    reviews: over.reviews ?? [],
    comments: [],
  });

function setup(
  view = viewJson(),
  caller = "kore-judge",
  json = false,
  extra: Record<string, unknown> = {},
) {
  const { run, ...made } = contextOf("42", {}, json, extra);
  const replies: Partial<Record<string, string>> = { api: `${caller}\n`, view };
  const answer = (_cmd: string, [first = "", second = ""]: string[]) =>
    Promise.resolve({ ...OK, stdout: replies[first] ?? replies[second] ?? "" });
  run.mockImplementation(answer);
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
  return { ...made, run, answer };
}

const reviewCalls = (run: ReturnType<typeof setup>["run"]) =>
  run.mock.calls.filter((c) => c[1][1] === "review");

const messageOf = (text: string) =>
  expect.objectContaining({ message: expect.stringContaining(text) });
const refusedWith = (context: unknown, text: string) =>
  expect(failed).toHaveBeenCalledWith(context, messageOf(text));

describe("harness judge approve", () => {
  it("approves the head the precheck verified with the pane's own gh identity", async () => {
    const { context, run, stdout } = setup();

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(checkedPrecheck).toHaveBeenCalledWith(context, ROOT, REPO, 42, [
      "bot",
    ]);
    expect(record).toHaveBeenCalledWith(context, reportOf());
    expect(reviewCalls(run)).toEqual([
      [
        "gh",
        [
          "pr",
          "review",
          "42",
          "--repo",
          REPO,
          "--approve",
          "--body",
          "sender: judge judge-test (judge approve)",
        ],
        { cwd: ROOT },
      ],
    ]);
    expect(stdout).toHaveBeenCalledWith("PR #42: approved at abc1234\n");
  });

  it("prints the approval as JSON under --json", async () => {
    const { context, stdout } = setup(viewJson(), "kore-judge", true);

    await approveCommands.approve?.run(context);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ pr: 42, approved: true, head: "abc1234", already: false })}\n`,
    );
  });

  it("approves nothing when the precheck does not pass, and says so on stderr", async () => {
    const { context, run, stdout, stderr } = setup();
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ ok: false }));
    vi.mocked(summary).mockReturnValue("SUMMARY");

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(stdout).toHaveBeenCalledWith("SUMMARY");
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "PR #42 was not approved: the precheck did not pass.",
      ),
    );
  });

  it("approves nothing when the precheck reports no head commit", async () => {
    const { context, run } = setup();
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ head: "" }));

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("harness judge approve refusals", () => {
  it("refuses a head that moved after the precheck verified it", async () => {
    const { context, run } = setup(viewJson({ head: "moved99" }));

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(reviewCalls(run)).toEqual([]);
    refusedWith(context, "moved from abc1234 to moved99");
  });

  it("refuses to approve a PR its own caller authored", async () => {
    const { context, run } = setup(viewJson({ author: "kore-judge" }));

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(reviewCalls(run)).toEqual([]);
    refusedWith(context, "authored by kore-judge");
  });

  it("hands a judge on Haiku to the light guard, and posts no approval when the guard refuses it", async () => {
    const env = { ...JUDGE_ENV, KORE_MODEL: "claude-haiku-5-5" };
    const { context, run } = setup(viewJson(), "kore-judge", false, { env });
    const report = reportOf({ light: true });
    vi.mocked(checkedPrecheck).mockResolvedValue(report);
    vi.mocked(assertLightJudge).mockImplementationOnce(() => {
      throw new JudgeError("refused");
    });

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(assertLightJudge).toHaveBeenCalledWith(report, env, 42);
    expect(run).not.toHaveBeenCalled();
    refusedWith(context, "refused");
  });
});

describe("harness judge approve idempotence and failures", () => {
  it("posts nothing again when the caller already approved this head", async () => {
    const { context, run, stdout } = setup(
      viewJson({ reviews: [reviewOf("kore-judge")] }),
    );
    vi.mocked(hasJudgeApproval).mockReturnValueOnce(true);

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(reviewCalls(run)).toEqual([]);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: already approved at abc1234\n",
    );
  });

  it.each([
    ["an approval at an older head", "APPROVED", "old0001", "kore-judge"],
    ["another login's approval", "APPROVED", "abc1234", "someone"],
    ["a request for changes", "CHANGES_REQUESTED", "abc1234", "kore-judge"],
  ])(
    "still approves when the only review is %s",
    async (_name, state, oid, who) => {
      const { context, run } = setup(
        viewJson({ reviews: [reviewOf(who, state, oid)] }),
      );

      expect(await approveCommands.approve?.run(context)).toBe(0);
      expect(reviewCalls(run)).toHaveLength(1);
    },
  );

  it("fails and names the cause when gh refuses the review", async () => {
    const { context, run, answer } = setup();
    run.mockImplementation((cmd: string, args: string[]) =>
      args[1] === "review"
        ? Promise.resolve({ code: 1, stdout: "", stderr: "denied\n" })
        : answer(cmd, args),
    );

    expect(await approveCommands.approve?.run(context)).toBe(1);
    refusedWith(context, "gh pr review failed for PR #42: denied");
  });

  it("names the missing login, not self-approval, when gh reports an empty caller", async () => {
    const { context, run } = setup(viewJson(), "");

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(reviewCalls(run)).toEqual([]);
    refusedWith(
      context,
      "gh could not report the login this pane runs as. Run `gh auth status`",
    );
  });

  it("approves nothing when gh cannot say who the caller is", async () => {
    const { context, run, answer } = setup();
    run.mockImplementation((cmd: string, args: string[]) =>
      args[0] === "api"
        ? Promise.resolve({ code: 1, stdout: "", stderr: "no auth\n" })
        : answer(cmd, args),
    );

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(reviewCalls(run)).toEqual([]);
  });

  it("approves nothing on unreadable PR output", async () => {
    const { context, run } = setup("not json");

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(reviewCalls(run)).toEqual([]);
  });
});

describe("harness judge approve as a GitHub App", () => {
  it("asks GraphQL's viewer for the caller, which an App installation token can read and REST /user cannot", async () => {
    const { context, run } = setup();

    await approveCommands.approve?.run(context);
    const lookups = run.mock.calls.filter((c) => c[1][0] === "api");
    expect(lookups).toEqual([
      [
        "gh",
        [
          "api",
          "graphql",
          "--field",
          "query={viewer{login}}",
          "--jq",
          ".data.viewer.login",
        ],
        { cwd: ROOT },
      ],
    ]);
  });

  it("refuses a PR the App itself authored though gh names the author without [bot]", async () => {
    const { context, run } = setup(
      viewJson({ author: "app/kore-judge" }),
      "kore-judge[bot]",
    );

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(reviewCalls(run)).toEqual([]);
  });
});

describe("harness judge approve: the sender line", () => {
  it("refuses to approve, before the precheck or any gh call, when the environment cannot name the sender", async () => {
    const { context, run } = setup();
    const unnamed = {
      ...context,
      deps: { ...context.deps, env: { KORE_ROLE: "judge" } },
    };

    expect(await approveCommands.approve?.run(unnamed)).toBe(1);
    expect(checkedPrecheck).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    refusedWith(unnamed, 'KORE_ROLE is "judge" but KORE_AGENT is not set');
  });
});
