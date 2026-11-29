// `plan ranking-record` as its own unit: it reads the ranking file, resolves the owner-items issue and its owner login,
// lists the issue's comments with read-only gh calls, and writes the ranking file only when the owner's reply sets one.
// The plan reply functions, the idea lookup and the owner login are mocked (ADR 0098); the refusals are real errors, so
// their messages reach the command unchanged. The runner answers every gh call, so this spec starts no process.

import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaError, numberedIssue } from "../idea/index.js";
import {
  RankingError,
  RankingRecordError,
  applyReply,
  findRankingItem,
  ownerReplyTo,
  parseRanking,
  rankingText,
  RANKING_PATH,
  type Ranking,
} from "../plan/index.js";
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
const FILE_TEXT = "the ranking proposal, which the mocked parser reads";
const WRITTEN = '{"products":{}}\n';
const RANKING: Ranking = {
  products: new Map([
    ["Rebuild the box", { value: 8, timeCriticality: "normal" }],
  ]),
  capabilities: new Map(),
};

interface Reply {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

const OK: Reply = { code: 0, stdout: "", stderr: "" };

/** The comments the gh listing prints, one JSON object per line, as the jq filter writes them. */
function listingOf(
  comments: { id: number; login: string; body: string }[],
): string {
  return comments
    .map((c) =>
      JSON.stringify({ id: c.id, user: { login: c.login }, body: c.body }),
    )
    .join("\n");
}

/** A runner that answers each gh call by its arguments, and records each call. */
function runnerAnswering(answer: (args: readonly string[]) => Reply) {
  return vi.fn(
    (
      _command: string,
      args: readonly string[],
      _options?: { input?: string },
    ): Promise<Reply> => Promise.resolve(answer(args)),
  );
}

function contextFor(
  runner: ReturnType<typeof runnerAnswering>,
  options: Record<string, string | boolean> = { ranking: "proposal.yaml" },
  json = false,
) {
  const stdout = vi.fn<(text: string) => void>();
  const readFile = vi.fn<(path: string) => Promise<string>>(() =>
    Promise.resolve(FILE_TEXT),
  );
  const writeFile = vi.fn<(path: string, text: string) => Promise<void>>(() =>
    Promise.resolve(),
  );
  const context = contextWith(
    {
      root: vi.fn(() => Promise.resolve(ROOT)),
      runner: { run: runner },
      fs: { readFile, writeFile },
      cwd: "/work",
      env: {},
      stdout,
      stderr: vi.fn(),
    },
    options,
    json,
  );
  return { context, stdout, readFile, writeFile };
}

const ITEM = { id: 10, login: "junners-bot", body: "the ranking item" };
const REPLY = { id: 15, login: OWNER, body: "approve" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(parseRanking).mockReturnValue(RANKING);
  vi.mocked(numberedIssue).mockResolvedValue({ number: "1923", repo: REPO });
  vi.mocked(ownerLogin).mockResolvedValue(OWNER);
  vi.mocked(findRankingItem).mockReturnValue(ITEM);
  vi.mocked(ownerReplyTo).mockReturnValue(REPLY);
  vi.mocked(applyReply).mockReturnValue(RANKING);
  vi.mocked(rankingText).mockReturnValue(WRITTEN);
});

describe("plan ranking-record: refusals before anything is read", () => {
  it("refuses a run with no --ranking, with nothing read or written", async () => {
    const runner = runnerAnswering(() => OK);
    const { context, writeFile } = contextFor(runner, {});

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /Missing --ranking/,
    );
    expect(runner).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("names the file and the fix when the ranking file is not there", async () => {
    const runner = runnerAnswering(() => OK);
    const { context, readFile, writeFile } = contextFor(runner);
    readFile.mockRejectedValueOnce(
      Object.assign(new Error("ENOENT"), { code: "ENOENT" }),
    );

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /no ranking file at \/work\/proposal\.yaml/,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses an owner-items issue it cannot resolve, and writes nothing", async () => {
    const runner = runnerAnswering(() => OK);
    const { context, writeFile } = contextFor(runner);
    vi.mocked(numberedIssue).mockRejectedValueOnce(
      new IdeaError("gh could not read the owner-items issue"),
    );

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /could not read the owner-items issue/,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("plan ranking-record: silence, a skipped reply and a missing item write nothing", () => {
  it("refuses when the ask has posted no ranking item, naming the ask to run first", async () => {
    const runner = runnerAnswering((args) =>
      args.includes("--paginate") ? { ...OK, stdout: listingOf([REPLY]) } : OK,
    );
    const { context, writeFile } = contextFor(runner);
    vi.mocked(findRankingItem).mockReturnValueOnce(undefined);

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /plan ranking-ask/,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("prints nothing written and exits 0 when the owner has not replied", async () => {
    const runner = runnerAnswering((args) =>
      args.includes("--paginate") ? { ...OK, stdout: listingOf([ITEM]) } : OK,
    );
    const { context, stdout, writeFile } = contextFor(runner);
    vi.mocked(ownerReplyTo).mockReturnValueOnce(undefined);

    await expect(rankingRecordCommand.run(context)).resolves.toBe(0);
    expect(writeFile).not.toHaveBeenCalled();
    expect(applyReply).not.toHaveBeenCalled();
    expect(stdout.mock.calls.join("")).toMatch(/nothing was written/);
  });

  it("reads the owner's reply by the owner login, and writes nothing when the window skips it", async () => {
    const runner = runnerAnswering((args) =>
      args.includes("--paginate") ? { ...OK, stdout: listingOf([ITEM]) } : OK,
    );
    const { context, writeFile } = contextFor(runner);
    vi.mocked(ownerReplyTo).mockReturnValueOnce(undefined);

    await rankingRecordCommand.run(context);

    expect(ownerReplyTo).toHaveBeenCalledWith(ITEM, [ITEM], OWNER);
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("plan ranking-record: the owner's reply writes the ranking file", () => {
  it("applies the reply to the file's ranking, and writes the checked text to the ranking path", async () => {
    const runner = runnerAnswering((args) =>
      args.includes("--paginate")
        ? { ...OK, stdout: listingOf([ITEM, { ...REPLY }]) }
        : OK,
    );
    const { context, writeFile } = contextFor(runner);

    await expect(rankingRecordCommand.run(context)).resolves.toBe(0);

    expect(applyReply).toHaveBeenCalledWith(REPLY.body, RANKING);
    expect(rankingText).toHaveBeenCalledWith(RANKING);
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(writeFile).toHaveBeenCalledWith(join(ROOT, RANKING_PATH), WRITTEN);
  });

  it("refuses an invalid reply with each problem named, and writes nothing", async () => {
    const runner = runnerAnswering((args) =>
      args.includes("--paginate") ? { ...OK, stdout: listingOf([ITEM]) } : OK,
    );
    const { context, writeFile } = contextFor(runner);
    vi.mocked(applyReply).mockImplementationOnce(() => {
      throw new RankingRecordError(
        "the reply sets no ranking; nothing was written:\n- Signals has value 4; use one of 1, 2, 3, 5, 8, 13",
      );
    });

    await expect(rankingRecordCommand.run(context)).rejects.toThrow(
      /Signals has value 4; use one of 1, 2, 3, 5, 8, 13/,
    );
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("refuses a ranking the schema check rejects, and writes nothing", async () => {
    const runner = runnerAnswering((args) =>
      args.includes("--paginate") ? { ...OK, stdout: listingOf([ITEM]) } : OK,
    );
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
    const runner = runnerAnswering((args) =>
      args.includes("--paginate") ? { ...OK, stdout: listingOf([ITEM]) } : OK,
    );
    const { context, stdout } = contextFor(
      runner,
      { ranking: "proposal.yaml" },
      true,
    );

    await rankingRecordCommand.run(context);

    const printed = JSON.parse(stdout.mock.calls.join("")) as {
      action: string;
      path: string;
    };
    expect(printed).toEqual({
      issue: 1923,
      action: "written",
      path: join(ROOT, RANKING_PATH),
    });
  });
});

describe("plan ranking-record: the runner only reads GitHub", () => {
  it("makes only read calls: the owner-items comments, never a post, edit or delete", async () => {
    const runner = runnerAnswering((args) =>
      args.includes("--paginate")
        ? { ...OK, stdout: listingOf([ITEM, REPLY]) }
        : OK,
    );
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
  });
});
