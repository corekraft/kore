import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  RANKING_PATH,
  RankingError,
  applyReply,
  findRankingItem,
  ownerReplyTo,
  rankingText,
  type Ranking,
} from "../plan/index.js";
import { CommandError } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { contextWith } from "./command-support.js";
import {
  authoredCommentsOf,
  ownerIssueOf,
  rankingOf,
  succeeded,
} from "./plan-ranking-ask.js";
import { ownerLogin } from "./poll-helpers.js";
import { rankingRecordCommand } from "./plan-ranking-record.js";

vi.mock("../ledger/index.js", () => ({ OWNER_ITEMS_ISSUE: 1923 }));
vi.mock("../plan/index.js", () => ({
  RANKING_PATH: "docs/domains/ranking.yaml",
  RANKING_RECORD_COMMAND: "plan ranking-record",
  RankingError: class extends Error {},
  RankingRecordError: class extends Error {},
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
  authoredCommentsOf: vi.fn(() => Promise.resolve({ value: undefined })),
  ownerIssueOf: vi.fn(),
  rankingOf: vi.fn(),
  succeeded: vi.fn((done: { stdout: string }) => done.stdout),
}));
vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));
vi.mock("./plan-ranking-record-help.js", () => ({ rankingRecordHelp: {} }));
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));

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
const REPLY = { id: 15, login: OWNER, body: "approve" };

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

function listingOf(comments: readonly Comment[]): string {
  return comments
    .map((c) =>
      JSON.stringify({ id: c.id, user: { login: c.login }, body: c.body }),
    )
    .join("\n");
}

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

function contextFor(
  runner: Runner,
  options: Record<string, string | boolean> = { ranking: "proposal.yaml" },
  json = false,
) {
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
    options,
    json,
  );
  return { context, stdout, writeFile };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(rankingOf).mockResolvedValue(RANKING);
  vi.mocked(ownerIssueOf).mockResolvedValue({ number: "1923", repo: REPO });
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(findRankingItem).mockReturnValue(ITEM);
  vi.mocked(ownerReplyTo).mockReturnValue(REPLY);
  vi.mocked(applyReply).mockReturnValue(RANKING);
  vi.mocked(rankingText).mockReturnValue(WRITTEN);
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `sender: the main session (${command})\n${body}`,
  }));
});

describe("plan ranking-record: refusals before anything is read", () => {
  it("refuses a run with no --ranking, with nothing read or written", async () => {
    const runner = runnerWith([]);
    const { context, writeFile } = contextFor(runner, {});

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /Missing --ranking/,
    );
    expect(rankingOf).not.toHaveBeenCalled();
    expect(runner).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("reads the ranking from the --ranking file, and a refusal there reads nothing from GitHub", async () => {
    const runner = runnerWith([]);
    const { context, writeFile } = contextFor(runner);
    vi.mocked(rankingOf).mockRejectedValueOnce(
      new CommandError("no ranking file at /work/proposal.yaml"),
    );

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /no ranking file at \/work\/proposal\.yaml/,
    );
    expect(rankingOf).toHaveBeenCalledWith(context.deps, "proposal.yaml");
    expect(runner).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("resolves the owner-items issue from the checkout, and refuses when it cannot, writing nothing", async () => {
    const runner = runnerWith([]);
    const { context, writeFile } = contextFor(runner);
    vi.mocked(ownerIssueOf).mockRejectedValueOnce(
      new CommandError("gh could not read the owner-items issue"),
    );

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /could not read the owner-items issue/,
    );
    expect(ownerIssueOf).toHaveBeenCalledWith(context.deps, ROOT);
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("plan ranking-record: silence, a skipped reply and a missing item write nothing", () => {
  it("refuses when the ask has posted no ranking item, naming the ask to run first", async () => {
    const runner = runnerWith([REPLY]);
    const { context, writeFile } = contextFor(runner);
    vi.mocked(findRankingItem).mockReturnValueOnce(undefined);

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /plan ranking-ask/,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("prints nothing written and exits 0 when the owner has not replied", async () => {
    const runner = runnerWith([ITEM]);
    const { context, stdout, writeFile } = contextFor(runner);
    vi.mocked(ownerReplyTo).mockReturnValueOnce(undefined);

    await expect(rankingRecordCommand.run(context)).resolves.toBe(0);
    expect(writeFile).not.toHaveBeenCalled();
    expect(applyReply).not.toHaveBeenCalled();
    expect(stdout.mock.calls.join("")).toMatch(/nothing was written/);
  });

  it("reads the owner's reply by the owner login, and writes nothing when the window skips it", async () => {
    const runner = runnerWith([ITEM]);
    const { context, writeFile } = contextFor(runner);
    vi.mocked(ownerReplyTo).mockReturnValueOnce(undefined);

    await rankingRecordCommand.run(context);

    expect(ownerReplyTo).toHaveBeenCalledWith(ITEM, [ITEM], OWNER);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("reads the comments through the authors' read when it gives them, so an untrusted item is never read", async () => {
    const runner = runnerWith([ITEM]);
    const { context } = contextFor(runner);
    vi.mocked(authoredCommentsOf).mockResolvedValueOnce({
      value: [
        {
          id: 7,
          body: "trusted",
          login: OWNER,
          createdAt: "t",
          url: "u",
          author: null,
        },
      ],
    } as never);

    await rankingRecordCommand.run(context);

    expect(ownerReplyTo).toHaveBeenCalledWith(
      expect.anything(),
      [{ id: 7, login: OWNER, body: "trusted" }],
      OWNER,
    );
  });

  it("refuses, naming the issue, when the authors' read cannot read the comments", async () => {
    const runner = runnerWith([ITEM]);
    const { context } = contextFor(runner);
    vi.mocked(authoredCommentsOf).mockResolvedValueOnce({
      error: "the comments carry no author field",
    });

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      "the comments carry no author field",
    );
    expect(ownerReplyTo).not.toHaveBeenCalled();
  });
});

describe("plan ranking-record: the owner's reply writes the ranking file", () => {
  it("applies the reply to the file's ranking, and writes the checked text to the ranking path", async () => {
    const runner = runnerWith([ITEM, { ...REPLY }]);
    const { context, writeFile } = contextFor(runner);

    await expect(rankingRecordCommand.run(context)).resolves.toBe(0);

    expect(applyReply).toHaveBeenCalledWith(REPLY.body, RANKING);
    expect(rankingText).toHaveBeenCalledWith(RANKING);
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(writeFile).toHaveBeenCalledWith(join(ROOT, RANKING_PATH), WRITTEN);
  });

  it("refuses a ranking the schema check rejects, and writes nothing", async () => {
    const runner = runnerWith([ITEM]);
    const { context, writeFile } = contextFor(runner);
    vi.mocked(rankingText).mockImplementationOnce(() => {
      throw new RankingError("ranking docs/domains/ranking.yaml is not usable");
    });

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /is not usable/,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("prints the action and the path as JSON when asked for JSON", async () => {
    const runner = runnerWith([ITEM]);
    const { context, stdout } = contextFor(
      runner,
      { ranking: "proposal.yaml" },
      true,
    );

    await rankingRecordCommand.run(context);

    const printed: unknown = JSON.parse(stdout.mock.calls.join(""));
    expect(printed).toEqual({
      issue: 1923,
      action: "written",
      path: join(ROOT, RANKING_PATH),
    });
  });
});

describe("plan ranking-record: the runner only reads GitHub on a write", () => {
  it("makes only read calls on the write path: the owner-items comments, never a post, edit or delete", async () => {
    const runner = runnerWith([ITEM, REPLY]);
    const { context } = contextFor(runner);

    await rankingRecordCommand.run(context);

    const calls = runner.mock.calls.map(([, args]) => args);
    expect(calls.length).toBeGreaterThan(0);
    for (const args of calls) {
      expect(args[0]).toBe("api");
      expect(args).not.toContain("--method");
      expect(args).not.toContain("--input");
      expect(args).not.toContain("issue");
    }
    expect(succeeded).toHaveBeenCalled();
    expect(signedBody).not.toHaveBeenCalled();
  });
});
