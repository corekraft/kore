import { describe, expect, it, vi, type Mock } from "vitest";
import { hasJudgeApproval, summary } from "../judge/index.js";
import { signedBody } from "../sender/index.js";
import {
  checkedPrecheck,
  failed,
  prNumber,
  record,
  reviewersOf,
  targetOf,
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
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  reviewersOf: vi.fn(),
  targetOf: vi.fn(),
}));

const UNDERCURRENT = "corekraft/undercurrent";
const SENDER = "sender: judge judge-test (judge approve)";

interface Review {
  author: { login: string };
  state: string;
  commit: { oid: string };
}

type Answer = (
  cmd: string,
  args: string[],
  options: { cwd: string },
) => Promise<typeof OK>;

const viewJson = (reviews: Review[] = [], head = "abc1234"): string =>
  JSON.stringify({
    author: { login: "app/kore-writer" },
    headRefOid: head,
    reviews: reviews.map((r) => ({
      body: SENDER,
      submittedAt: "2026-01-02T03:00:00Z",
      ...r,
    })),
    comments: [],
  });

const RERUN = `harness judge approve 5 --repo ${UNDERCURRENT}`;

function setup(
  reviews: Review[] = [],
  caller = "kore-judge",
  head = "abc1234",
) {
  const { run: untyped, ...made } = contextOf("5", { repo: UNDERCURRENT });
  const run = untyped as Mock<Answer>;
  const answer: Answer = (_cmd, args) => {
    if (args[0] === "api") {
      return Promise.resolve({ ...OK, stdout: `${caller}\n` });
    }
    if (args[0] === "pr" && args[1] === "view") {
      return Promise.resolve({ ...OK, stdout: viewJson(reviews, head) });
    }
    return Promise.resolve(OK);
  };
  run.mockImplementation(answer);
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(5);
  vi.mocked(signedBody).mockReturnValue({ body: SENDER });
  vi.mocked(targetOf).mockResolvedValue({
    repo: UNDERCURRENT,
    mode: "app",
    origin: REPO,
  });
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
  return { ...made, run };
}

const reviewCalls = (run: ReturnType<typeof setup>["run"]) =>
  run.mock.calls.filter((c) => c[1][1] === "review");

describe("harness judge approve --repo approves a named repository's verified head", () => {
  it("runs the precheck in app mode and posts one approving review in the named repository", async () => {
    const { context, run, stdout } = setup();

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(targetOf).toHaveBeenCalledWith(context);
    expect(checkedPrecheck).toHaveBeenCalledWith(
      context,
      ROOT,
      UNDERCURRENT,
      5,
      ["bot"],
      true,
    );
    expect(record).toHaveBeenCalledWith(context, reportOf(), true);
    expect(reviewCalls(run)).toEqual([
      [
        "gh",
        [
          "pr",
          "review",
          "5",
          "--repo",
          UNDERCURRENT,
          "--approve",
          "--body",
          SENDER,
        ],
        { cwd: ROOT },
      ],
    ]);
    expect(stdout).toHaveBeenCalledWith("PR #5: approved at abc1234\n");
  });

  it("sends every call that addresses the PR to the named repository", async () => {
    const { context, run } = setup();

    await approveCommands.approve?.run(context);
    const addressed = run.mock.calls.filter((c) => c[1][0] === "pr");
    expect(addressed.map((c) => c[1][1])).toEqual(["view", "review"]);
    for (const [, args] of addressed) {
      expect(args.join(" ")).toContain(`--repo ${UNDERCURRENT}`);
    }
  });

  it("posts no review and exits 1 when the precheck of the named repository does not pass", async () => {
    const { context, run, stderr } = setup();
    vi.mocked(checkedPrecheck).mockResolvedValue(
      reportOf({ ok: false, pr: 5 }),
    );
    vi.mocked(summary).mockReturnValue("SUMMARY");

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(reviewCalls(run)).toEqual([]);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("PR #5 was not approved"),
    );
  });

  it("posts no second review when the caller already approved this head of the named repository", async () => {
    const approved: Review = {
      author: { login: "kore-judge" },
      state: "APPROVED",
      commit: { oid: "abc1234" },
    };
    const { context, run, stdout } = setup([approved]);
    vi.mocked(hasJudgeApproval).mockReturnValueOnce(true);

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(reviewCalls(run)).toEqual([]);
    expect(stdout).toHaveBeenCalledWith("PR #5: already approved at abc1234\n");
  });
});

describe("harness judge approve --repo naming origin keeps the platform path", () => {
  it("keeps the platform path, with no app flag, when the named repository is origin itself", async () => {
    const { context, run } = setup();
    vi.mocked(targetOf).mockResolvedValue({
      repo: REPO,
      mode: "platform",
      origin: REPO,
    });

    expect(await approveCommands.approve?.run(context)).toBe(0);
    expect(checkedPrecheck).toHaveBeenCalledWith(context, ROOT, REPO, 5, [
      "bot",
    ]);
    expect(record).toHaveBeenCalledWith(context, reportOf());
    expect(reviewCalls(run)).toHaveLength(1);
  });

  it("declares the repo flag beside the reviewer flag", () => {
    expect(approveCommands.approve?.options).toEqual({
      reviewer: "string",
      repo: "string",
    });
  });
});

describe("harness judge approve --repo refusals name the repository", () => {
  it("tells the operator to fix the named repository, never to send the origin PR back", async () => {
    const { context, stderr } = setup();
    vi.mocked(checkedPrecheck).mockResolvedValue(
      reportOf({ ok: false, pr: 5 }),
    );

    expect(await approveCommands.approve?.run(context)).toBe(1);
    const message = String(stderr.mock.calls[0]?.[0]);
    expect(message).toContain(
      `Fix what it reports in ${UNDERCURRENT}, then rerun \`${RERUN}\`.`,
    );
    expect(message).not.toContain("send-back");
  });

  it("names --repo in the rerun advice when the head moved after the precheck", async () => {
    const { context, run } = setup([], "kore-judge", "moved99");

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(run.mock.calls.filter((c) => c[1][1] === "review")).toEqual([]);
    expect(failed).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        message: expect.stringContaining(`Rerun \`${RERUN}\``),
      }),
    );
  });

  it("names --repo in the rerun advice when the caller's login cannot be read", async () => {
    const { context } = setup([], "");

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        message: expect.stringContaining(`rerun \`${RERUN}\``),
      }),
    );
  });

  it("signs the approval with the sender line of the pane's own role", async () => {
    const { context } = setup();

    await approveCommands.approve?.run(context);
    expect(signedBody).toHaveBeenCalledWith(JUDGE_ENV, "judge approve", "");
  });
});
