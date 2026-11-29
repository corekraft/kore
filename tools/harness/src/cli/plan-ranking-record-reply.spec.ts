// `plan ranking-record` on the owner's reply: an invalid reply gets one signed refusal on the ranking item and writes
// nothing; a rerun posts nothing new; a schema refusal posts nothing, since the owner's reply is not at fault; and a
// duplicate item is refused cleanly. The ranking reader, the issue resolver and the gh-result check (plan-ranking-ask),
// the plan reply functions, the refusal helpers, the sender and the owner login are faked (ADR 0098), so this spec
// asserts the command's own wiring. The gh runner is faked and answers every call, so nothing is posted.

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  RankingError,
  RankingRecordError,
  applyReply,
  findRankingItem,
  ownerReplyTo,
  rankingText,
  refusalMarkerOf,
  type Ranking,
} from "../plan/index.js";
import { CommandError } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { contextWith } from "./command-support.js";
import { ownerIssueOf, rankingOf, succeeded } from "./plan-ranking-ask.js";
import { ownerLogin } from "./poll-helpers.js";
import { rankingRecordCommand } from "./plan-ranking-record.js";

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  applyReply: vi.fn(),
  findRankingItem: vi.fn(),
  ownerReplyTo: vi.fn(),
  refusalBodyOf: vi.fn(
    (reply: { readonly id: number }, problem: string) =>
      `refusal ${reply.id}: ${problem}`,
  ),
  refusalMarkerOf: vi.fn((id: number) => `<!-- refusal:${id} -->`),
  rankingText: vi.fn(),
}));
vi.mock("./plan-ranking-ask.js", () => ({
  ownerIssueOf: vi.fn(),
  rankingOf: vi.fn(),
  succeeded: vi.fn((done: { stdout: string }) => done.stdout),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  signedBody: vi.fn(),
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
const BAD = { id: 15, login: OWNER, body: "bad" };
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
      fs: { writeFile },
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

/** Makes the owner's reply invalid: the reply is read, and applying it raises the refusal. */
function invalidReply(reply: { id: number; login: string; body: string }) {
  vi.mocked(ownerReplyTo).mockReturnValueOnce(reply);
  vi.mocked(applyReply).mockImplementationOnce(() => {
    throw new RankingRecordError(PROBLEM);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(rankingOf).mockResolvedValue(RANKING);
  vi.mocked(ownerIssueOf).mockResolvedValue({ number: "1923", repo: REPO });
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(findRankingItem).mockReturnValue(ITEM);
  vi.mocked(applyReply).mockReturnValue(RANKING);
  vi.mocked(rankingText).mockReturnValue(WRITTEN);
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `sender: the main session (${command})\n${body}`,
  }));
});

describe("plan ranking-record: an invalid reply is refused on the item", () => {
  it("signs the refusal as this command and posts it once to the owner-items issue, writing nothing", async () => {
    const runner = runnerWith([ITEM, BAD]);
    const { context, writeFile } = contextFor(runner);
    invalidReply(BAD);

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /Signals has value 4/,
    );

    expect(writeFile).not.toHaveBeenCalled();
    expect(signedBody).toHaveBeenCalledWith(
      context.deps.env,
      "plan ranking-record",
      `refusal 15: ${PROBLEM}`,
    );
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
    expect(posts[0]?.body).toBe(
      `sender: the main session (plan ranking-record)\nrefusal 15: ${PROBLEM}`,
    );
  });

  it("posts nothing when the sender cannot name the session, and says why", async () => {
    const runner = runnerWith([ITEM, BAD]);
    const { context, writeFile } = contextFor(runner);
    invalidReply(BAD);
    vi.mocked(signedBody).mockReturnValueOnce({
      error: "KORE_ROLE is set but KORE_AGENT is not",
    });

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /KORE_AGENT is not/,
    );
    expect(postsOf(runner)).toHaveLength(0);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("posts nothing new on a rerun when the refusal for that reply is already on the item", async () => {
    const existing = {
      id: 16,
      login: "junners-bot",
      body: `sender: the main session (plan ranking-record)\n${refusalMarkerOf(15)}\nrefused`,
    };
    const runner = runnerWith([ITEM, BAD, existing]);
    const { context, writeFile } = contextFor(runner);
    invalidReply(BAD);

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /Signals has value 4/,
    );

    expect(writeFile).not.toHaveBeenCalled();
    expect(postsOf(runner)).toHaveLength(0);
  });
});

describe("plan ranking-record: refusals that are not owed, and a clean duplicate refusal", () => {
  it("posts a refusal for a new invalid reply even after one was posted for an earlier reply", async () => {
    const earlier = {
      id: 16,
      login: "junners-bot",
      body: `sender: the main session (plan ranking-record)\n${refusalMarkerOf(12)}\nrefused`,
    };
    const runner = runnerWith([ITEM, BAD, earlier]);
    const { context } = contextFor(runner);
    invalidReply(BAD);

    await expect(rankingRecordCommand.run(context)).rejects.toThrow();

    expect(postsOf(runner)).toHaveLength(1);
  });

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

  it("refuses more than one ranking item with a command error naming the duplicates, writing and posting nothing", async () => {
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

describe("plan ranking-record: a write names the next step", () => {
  it("writes the checked text to the ranking path and names the next step, posting nothing", async () => {
    const runner = runnerWith([ITEM, GOOD]);
    const { context, stdout, writeFile } = contextFor(runner);
    vi.mocked(ownerReplyTo).mockReturnValueOnce(GOOD);

    await expect(rankingRecordCommand.run(context)).resolves.toBe(0);

    expect(writeFile).toHaveBeenCalledWith(
      expect.stringContaining("docs/domains/ranking.yaml"),
      WRITTEN,
    );
    expect(postsOf(runner)).toHaveLength(0);
    expect(succeeded).toHaveBeenCalled();
    expect(stdout.mock.calls.join("")).toMatch(
      /commit docs\/domains\/ranking\.yaml in a worktree and open it with harness pr open/,
    );
  });
});
