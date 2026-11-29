// `plan ranking-ask` as its own unit: it reads and parses the ranking file, resolves the owner-items issue,
// hands the ask the spawn environment, and wires three gh calls behind the ports the ask uses. The plan,
// idea and sender domains are mocked (ADR 0098); the parser's refusal is a real RankingError, so its
// message reaches the command unchanged. The gh calls are faked, so this spec starts no process.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaError, numberedIssue } from "../idea/index.js";
import {
  RankingError,
  RankingAskError,
  askRanking,
  parseRanking,
  type Ranking,
  type RankingAskPorts,
} from "../plan/index.js";
import { signedBody } from "../sender/index.js";
import { contextWith } from "./command-support.js";
import { rankingAskCommand } from "./plan-ranking-ask.js";

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  askRanking: vi.fn(),
  parseRanking: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  numberedIssue: vi.fn(),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  signedBody: vi.fn(),
}));

const ROOT = "/repo";
const REPO = "corekraft/kore";
const ENV = { KORE_ROLE: "writer", KORE_AGENT: "fix-x" };
const URL = "https://github.com/corekraft/kore/issues/1923#issuecomment-9";
const BODY = "sender: writer fix-x (plan ranking-ask)\nthe signed item";
const RANKING_TEXT = JSON.stringify({
  products: { "Rebuild the box": { value: 8, timeCriticality: "normal" } },
  capabilities: {},
});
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

/** A runner that answers each gh call by its arguments. */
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
  const stderr = vi.fn<(text: string) => void>();
  const readFile = vi.fn<(path: string) => Promise<string>>(() =>
    Promise.resolve(RANKING_TEXT),
  );
  const context = contextWith(
    {
      root: vi.fn(() => Promise.resolve(ROOT)),
      runner: { run: runner },
      fs: { readFile },
      cwd: "/work",
      env: ENV,
      stdout,
      stderr,
    },
    options,
    json,
  );
  return { context, stdout, readFile };
}

/** The ports the command handed to the ask: the command must have run first. */
function portsOf(): RankingAskPorts {
  const call = vi.mocked(askRanking).mock.calls[0];
  if (call === undefined) {
    throw new Error("the command did not call askRanking");
  }
  return call[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(parseRanking).mockReturnValue(RANKING);
  vi.mocked(numberedIssue).mockResolvedValue({ number: "1923", repo: REPO });
  vi.mocked(askRanking).mockResolvedValue({ action: "posted", url: URL });
});

describe("plan ranking-ask: refusals before the ask", () => {
  it("refuses a run with no --ranking, with nothing read or asked", async () => {
    const runner = runnerAnswering(() => OK);
    const { context } = contextFor(runner, {});

    await expect(rankingAskCommand.run(context)).rejects.toThrow(
      /Missing --ranking/,
    );
    expect(parseRanking).not.toHaveBeenCalled();
    expect(askRanking).not.toHaveBeenCalled();
  });

  it("names the file and the fix when the ranking file is not there", async () => {
    const runner = runnerAnswering(() => OK);
    const { context, readFile } = contextFor(runner);
    readFile.mockRejectedValueOnce(
      Object.assign(new Error("ENOENT"), { code: "ENOENT" }),
    );

    await expect(rankingAskCommand.run(context)).rejects.toThrow(
      /no ranking file at \/work\/proposal\.yaml/,
    );
    expect(askRanking).not.toHaveBeenCalled();
  });

  it("passes a parser refusal through with each problem and its fix, and asks nothing", async () => {
    const runner = runnerAnswering(() => OK);
    const { context } = contextFor(runner);
    vi.mocked(parseRanking).mockImplementationOnce(() => {
      throw new RankingError(
        "ranking proposal.yaml is not usable:\n- products.Rebuild the box.value is 4; use one of 1, 2, 3, 5, 8, 13",
      );
    });

    await expect(rankingAskCommand.run(context)).rejects.toThrow(
      /products\.Rebuild the box\.value is 4/,
    );
    expect(askRanking).not.toHaveBeenCalled();
  });

  it("names the owner-items issue's failure with its fix, and asks nothing", async () => {
    const runner = runnerAnswering(() => OK);
    const { context } = contextFor(runner);
    vi.mocked(numberedIssue).mockRejectedValueOnce(
      new IdeaError("gh repo view failed. Check `gh auth status`."),
    );

    await expect(rankingAskCommand.run(context)).rejects.toThrow(
      /gh repo view failed/,
    );
    expect(askRanking).not.toHaveBeenCalled();
  });

  it("names the ask's own refusal as the command's message", async () => {
    const runner = runnerAnswering(() => OK);
    const { context } = contextFor(runner);
    vi.mocked(askRanking).mockRejectedValueOnce(
      new RankingAskError("2 comments on the owner-items issue carry the item"),
    );

    await expect(rankingAskCommand.run(context)).rejects.toThrow(
      /2 comments on the owner-items issue/,
    );
  });
});

describe("plan ranking-ask: the ask and its output", () => {
  it("asks with the parsed ranking and the owner-items issue, and prints the posted URL", async () => {
    const runner = runnerAnswering(() => OK);
    const { context, stdout } = contextFor(runner);

    const code = await rankingAskCommand.run(context);

    expect(code).toBe(0);
    expect(numberedIssue).toHaveBeenCalledWith(expect.anything(), ROOT, "1923");
    expect(askRanking).toHaveBeenCalledWith(expect.anything(), RANKING);
    expect(stdout).toHaveBeenCalledWith(
      `Posted the ranking item on #1923: ${URL}\n`,
    );
  });

  it("prints Updated when the ask updated the item it posted before", async () => {
    const runner = runnerAnswering(() => OK);
    const { context, stdout } = contextFor(runner);
    vi.mocked(askRanking).mockResolvedValueOnce({
      action: "updated",
      url: URL,
    });

    await rankingAskCommand.run(context);

    expect(stdout).toHaveBeenCalledWith(
      `Updated the ranking item on #1923: ${URL}\n`,
    );
  });

  it("prints one JSON object with the action, the issue and the URL under --json", async () => {
    const runner = runnerAnswering(() => OK);
    const { context, stdout } = contextFor(
      runner,
      { ranking: "proposal.yaml" },
      true,
    );

    await rankingAskCommand.run(context);

    const printed = stdout.mock.calls.map((call) => call[0]).join("");
    expect(JSON.parse(printed)).toEqual({
      action: "posted",
      issue: 1923,
      url: URL,
    });
  });

  it("leaves the signing to the ask, and never signs the item itself", async () => {
    const runner = runnerAnswering(() => OK);
    const { context } = contextFor(runner);

    await rankingAskCommand.run(context);

    expect(signedBody).not.toHaveBeenCalled();
  });
});

describe("plan ranking-ask: the gh wiring behind the ports", () => {
  it("hands the ask the spawn environment", async () => {
    const runner = runnerAnswering(() => OK);
    const { context } = contextFor(runner);

    await rankingAskCommand.run(context);

    expect(portsOf().env).toEqual(ENV);
  });

  it("reads the item's comments with the marker and returns their ids", async () => {
    const runner = runnerAnswering(() => ({ ...OK, stdout: "42\n43\n" }));
    const { context } = contextFor(runner);
    await rankingAskCommand.run(context);

    await expect(portsOf().existing()).resolves.toEqual([42, 43]);
    const [command, args] = runner.mock.calls[0] ?? [];
    expect(command).toBe("gh");
    expect(args).toEqual([
      "api",
      `repos/${REPO}/issues/1923/comments`,
      "--paginate",
      "--jq",
      '.[] | select(.body | contains("<!-- ranking-ask:item -->")) | .id',
    ]);
  });

  it("names gh's cause and the fix when reading the comments fails", async () => {
    const runner = runnerAnswering(() => OK);
    const { context } = contextFor(runner);
    await rankingAskCommand.run(context);
    runner.mockImplementation(() =>
      Promise.resolve({ code: 1, stdout: "", stderr: "HTTP 500" }),
    );

    await expect(portsOf().existing()).rejects.toThrow(
      /gh api failed to read the comments on #1923: HTTP 500\. Check `gh auth status`/,
    );
  });
});

describe("plan ranking-ask: posting and updating through gh", () => {
  it("posts the signed body on stdin as a comment on the owner-items issue", async () => {
    const runner = runnerAnswering(() => ({ ...OK, stdout: `${URL}\n` }));
    const { context } = contextFor(runner);
    await rankingAskCommand.run(context);
    runner.mockClear();

    await expect(portsOf().post(BODY)).resolves.toBe(URL);

    const [command, args, options] = runner.mock.calls[0] ?? [];
    expect(command).toBe("gh");
    expect(args).toEqual([
      "issue",
      "comment",
      "1923",
      "--repo",
      REPO,
      "--body-file",
      "-",
    ]);
    expect(options?.input).toBe(BODY);
  });

  it("names gh's cause and the fix when the post fails", async () => {
    const runner = runnerAnswering(() => OK);
    const { context } = contextFor(runner);
    await rankingAskCommand.run(context);
    runner.mockImplementation(() =>
      Promise.resolve({ code: 1, stdout: "", stderr: "HTTP 403" }),
    );

    await expect(portsOf().post(BODY)).rejects.toThrow(
      /gh issue comment failed for issue #1923: HTTP 403\. Check `gh auth status`/,
    );
  });

  it("replaces the body of the comment it found, by its id, with the signed body", async () => {
    const runner = runnerAnswering(() => ({ ...OK, stdout: `${URL}\n` }));
    const { context } = contextFor(runner);
    await rankingAskCommand.run(context);
    runner.mockClear();

    await expect(portsOf().update(42, BODY)).resolves.toBe(URL);

    const [command, args, options] = runner.mock.calls[0] ?? [];
    expect(command).toBe("gh");
    expect(args).toEqual([
      "api",
      "--method",
      "PATCH",
      `repos/${REPO}/issues/comments/42`,
      "--input",
      "-",
      "--jq",
      ".html_url",
    ]);
    expect(JSON.parse(options?.input ?? "{}")).toEqual({ body: BODY });
  });
});
