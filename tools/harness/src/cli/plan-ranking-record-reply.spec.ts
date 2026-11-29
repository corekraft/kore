// `plan ranking-record` on the owner's reply: an invalid reply gets one signed refusal on the ranking item and writes
// nothing; a rerun posts nothing new; a schema refusal posts nothing, since the owner's reply is not at fault; and a
// write names the next step. The gh runner is faked and answers every call, so nothing is posted. The plan reply
// functions, the idea lookup and the owner login are mocked (ADR 0098).

import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { numberedIssue } from "../idea/index.js";
import {
  RANKING_PATH,
  RankingError,
  RankingRecordError,
  applyReply,
  findRankingItem,
  ownerReplyTo,
  parseRanking,
  rankingText,
  refusalMarkerOf,
  type Ranking,
} from "../plan/index.js";
import { CommandError } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { ownerLogin } from "./poll-helpers.js";
import { rankingRecordCommand } from "./plan-ranking-record.js";

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  applyReply: vi.fn(),
  findRankingItem: vi.fn(),
  ownerReplyTo: vi.fn(),
  parseRanking: vi.fn(),
  rankingText: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  numberedIssue: vi.fn(),
}));
vi.mock("./poll-helpers.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ownerLogin: vi.fn(),
}));

const ROOT = "/repo";
const REPO = "corekraft/kore";
const OWNER = "junners";
const WRITTEN = '{"products":{}}\n';
const RANKING: Ranking = {
  products: new Map([
    ["Rebuild the box", { value: 8, timeCriticality: "normal" }],
  ]),
  capabilities: new Map(),
};
const ITEM = { id: 10, login: "junners-bot", body: "the ranking item" };
const BAD = { id: 15, login: OWNER, body: "- Signals: value 4, urgent" };
const GOOD = { id: 17, login: OWNER, body: "approve" };
const PROBLEM =
  "the reply sets no ranking; nothing was written:\n- Signals has value 4; use one of 1, 2, 3, 5, 8, 13";

interface Comment {
  readonly id: number;
  readonly login: string;
  readonly body: string;
}

interface Reply {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

const OK: Reply = { code: 0, stdout: "", stderr: "" };

/** The comments the gh listing prints, one JSON object per line, as the jq filter writes them. */
function listingOf(comments: readonly Comment[]): string {
  return comments
    .map((c) =>
      JSON.stringify({ id: c.id, user: { login: c.login }, body: c.body }),
    )
    .join("\n");
}

/** A runner that answers the listing with the comments, and every other call with nothing; nothing is sent. */
function runnerWith(comments: readonly Comment[]) {
  return vi.fn(
    (
      _command: string,
      args: readonly string[],
      _options?: { input?: string },
    ): Promise<Reply> =>
      Promise.resolve(
        args.includes("--paginate")
          ? { ...OK, stdout: listingOf(comments) }
          : OK,
      ),
  );
}

type Runner = ReturnType<typeof runnerWith>;

function contextFor(runner: Runner) {
  const stdout = vi.fn<(text: string) => void>();
  const writeFile = vi.fn<(path: string, text: string) => Promise<void>>(() =>
    Promise.resolve(),
  );
  const context = contextWith(
    {
      root: vi.fn(() => Promise.resolve(ROOT)),
      runner: { run: runner },
      fs: {
        readFile: vi.fn(() => Promise.resolve("the proposal")),
        writeFile,
      },
      cwd: "/work",
      env: {},
      stdout,
      stderr: vi.fn(),
    },
    { ranking: "proposal.yaml" },
  );
  return { context, stdout, writeFile };
}

/** The gh issue comments a run posted, each as its arguments and its body. */
function postsOf(runner: Runner) {
  return runner.mock.calls
    .filter(([, args]) => args[0] === "issue" && args[1] === "comment")
    .map(([, args, options]) => ({ args, body: options?.input ?? "" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(parseRanking).mockReturnValue(RANKING);
  vi.mocked(numberedIssue).mockResolvedValue({ number: "1923", repo: REPO });
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(findRankingItem).mockReturnValue(ITEM);
  vi.mocked(applyReply).mockReturnValue(RANKING);
  vi.mocked(rankingText).mockReturnValue(WRITTEN);
});

describe("plan ranking-record: an invalid reply gets one signed refusal", () => {
  it("posts one signed refusal on the ranking item, writes no file, and refuses", async () => {
    const runner = runnerWith([ITEM, BAD]);
    const { context, writeFile } = contextFor(runner);
    vi.mocked(ownerReplyTo).mockReturnValueOnce(BAD);
    vi.mocked(applyReply).mockImplementationOnce(() => {
      throw new RankingRecordError(PROBLEM);
    });

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /Signals has value 4/,
    );

    expect(writeFile).not.toHaveBeenCalled();
    const posts = postsOf(runner);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.args).toEqual([
      "issue",
      "comment",
      "1923",
      "--repo",
      REPO,
      "--body-file",
      "-",
    ]);
    const body = posts[0]?.body ?? "";
    expect(
      body.startsWith("sender: the main session (plan ranking-record)\n"),
    ).toBe(true);
    expect(body).toContain(refusalMarkerOf(15));
    expect(body).toMatch(/^> - Signals: value 4, urgent$/m);
    expect(body).toContain("Signals has value 4; use one of 1, 2, 3, 5, 8, 13");
  });

  it("posts nothing new on a rerun when the refusal for that reply is already on the item", async () => {
    const existing = {
      id: 16,
      login: "junners-bot",
      body: `sender: the main session (plan ranking-record)\n${refusalMarkerOf(15)}\nrefused`,
    };
    const runner = runnerWith([ITEM, BAD, existing]);
    const { context, writeFile } = contextFor(runner);
    vi.mocked(ownerReplyTo).mockReturnValueOnce(BAD);
    vi.mocked(applyReply).mockImplementationOnce(() => {
      throw new RankingRecordError(PROBLEM);
    });

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /Signals has value 4/,
    );

    expect(writeFile).not.toHaveBeenCalled();
    expect(postsOf(runner)).toHaveLength(0);
  });

  it("posts a refusal for a new invalid reply even after one was posted for an earlier reply", async () => {
    const earlier = {
      id: 16,
      login: "junners-bot",
      body: `sender: the main session (plan ranking-record)\n${refusalMarkerOf(12)}\nrefused`,
    };
    const runner = runnerWith([ITEM, BAD, earlier]);
    const { context } = contextFor(runner);
    vi.mocked(ownerReplyTo).mockReturnValueOnce(BAD);
    vi.mocked(applyReply).mockImplementationOnce(() => {
      throw new RankingRecordError(PROBLEM);
    });

    await expect(rankingRecordCommand.run(context)).rejects.toThrow();

    expect(postsOf(runner)).toHaveLength(1);
  });
});

describe("plan ranking-record: more than one ranking item is refused cleanly", () => {
  it("refuses with a command error naming the duplicates, writes nothing, and posts nothing", async () => {
    const runner = runnerWith([ITEM, { ...ITEM, id: 11 }, GOOD]);
    const { context, writeFile } = contextFor(runner);
    vi.mocked(findRankingItem).mockImplementationOnce(() => {
      throw new RankingRecordError(
        "2 comments on the owner-items issue carry the ranking item, so a reply cannot be tied to one of them. Delete all but the one the owner replies to, then rerun.",
      );
    });

    const failure = await rankingRecordCommand
      .run(context)
      .catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(CommandError);
    if (!(failure instanceof CommandError)) {
      throw new Error("the duplicate-item refusal is not a command error");
    }
    expect(failure.message).toMatch(/2 comments on the owner-items issue/);
    expect(writeFile).not.toHaveBeenCalled();
    expect(postsOf(runner)).toHaveLength(0);
  });
});

describe("plan ranking-record: what does not post, and what a write says", () => {
  it("posts nothing when the schema check refuses the file, since the owner's reply is not at fault", async () => {
    const runner = runnerWith([ITEM, GOOD]);
    const { context, writeFile } = contextFor(runner);
    vi.mocked(ownerReplyTo).mockReturnValueOnce(GOOD);
    vi.mocked(rankingText).mockImplementationOnce(() => {
      throw new RankingError("ranking docs/domains/ranking.yaml is not usable");
    });

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /is not usable/,
    );

    expect(writeFile).not.toHaveBeenCalled();
    expect(postsOf(runner)).toHaveLength(0);
  });

  it("writes the checked text to the ranking path and names the next step", async () => {
    const runner = runnerWith([ITEM, GOOD]);
    const { context, stdout, writeFile } = contextFor(runner);
    vi.mocked(ownerReplyTo).mockReturnValueOnce(GOOD);

    await expect(rankingRecordCommand.run(context)).resolves.toBe(0);

    expect(writeFile).toHaveBeenCalledWith(join(ROOT, RANKING_PATH), WRITTEN);
    expect(postsOf(runner)).toHaveLength(0);
    expect(stdout.mock.calls.join("")).toMatch(
      /commit docs\/domains\/ranking\.yaml in a worktree and open it with harness pr open/,
    );
  });
});
