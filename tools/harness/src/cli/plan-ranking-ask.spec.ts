// `plan ranking-ask` through a runner-mocked gh: a missing flag, file or valid ranking refuses before anything
// is posted; a new item is posted once with the sender line; a rerun updates the item it posted; two items
// are refused with nothing changed; a failed gh call names its cause. The gh calls are faked, so this spec
// starts no process (ADR 0098).

import { describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { rankingAskCommand } from "./plan-ranking-ask.js";

const ROOT = "/repo";
const REPO = "corekraft/kore";
const COMMENTS = `repos/${REPO}/issues/1923/comments`;
const URL = "https://github.com/corekraft/kore/issues/1923#issuecomment-9";
const RANKING = JSON.stringify({
  products: {
    "Rebuild the box": { value: 8, timeCriticality: "normal" },
  },
  capabilities: {},
});

interface Reply {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

const OK: Reply = { code: 0, stdout: "", stderr: "" };

/** A runner that answers each gh call by its arguments; any other call is a test error. */
function fakeGh(existing: string, post: Reply = { ...OK, stdout: URL }) {
  return vi.fn(
    (
      command: string,
      args: readonly string[],
      _options?: { input?: string },
    ): Promise<Reply> => {
      if (command !== "gh") {
        throw new Error(`unexpected command ${command}`);
      }
      if (args[0] === "repo" && args[1] === "view") {
        return Promise.resolve({
          ...OK,
          stdout: JSON.stringify({ nameWithOwner: REPO }),
        });
      }
      if (args[0] === "api" && args.includes(COMMENTS)) {
        return Promise.resolve({ ...OK, stdout: existing });
      }
      if (args[0] === "api" && args.includes("--method")) {
        return Promise.resolve({ ...OK, stdout: URL });
      }
      if (args[0] === "issue" && args[1] === "comment") {
        return Promise.resolve(post);
      }
      throw new Error(`unexpected gh call ${args.join(" ")}`);
    },
  );
}

function contextFor(
  runner: ReturnType<typeof fakeGh>,
  options: Record<string, string | boolean> = { ranking: "proposal.yaml" },
  json = false,
  env: Record<string, string | undefined> = {},
) {
  const stdout = vi.fn<(text: string) => void>();
  const stderr = vi.fn<(text: string) => void>();
  const readFile = vi.fn<(path: string) => Promise<string>>(() =>
    Promise.resolve(RANKING),
  );
  const context = contextWith(
    {
      root: vi.fn(() => Promise.resolve(ROOT)),
      runner: { run: runner },
      fs: { readFile },
      cwd: "/work",
      env,
      stdout,
      stderr,
    },
    options,
    json,
  );
  return { context, stdout, stderr, readFile };
}

/** The gh calls a run made, each as its arguments. */
function ghCalls(runner: ReturnType<typeof fakeGh>): string[][] {
  return runner.mock.calls.map((call) => [...call[1]]);
}

describe("plan ranking-ask: refusals before any post", () => {
  it("refuses a run with no --ranking, with nothing read or posted", async () => {
    const runner = fakeGh("");
    const { context } = contextFor(runner, {});

    await expect(rankingAskCommand.run(context)).rejects.toThrow(
      /Missing --ranking/,
    );
    expect(runner).not.toHaveBeenCalled();
  });

  it("names the file and the fix when the ranking file is not there", async () => {
    const runner = fakeGh("");
    const { context, readFile } = contextFor(runner);
    readFile.mockRejectedValueOnce(
      Object.assign(new Error("ENOENT"), { code: "ENOENT" }),
    );

    await expect(rankingAskCommand.run(context)).rejects.toThrow(
      /no ranking file at \/work\/proposal\.yaml/,
    );
    expect(runner).not.toHaveBeenCalled();
  });

  it("refuses an invalid ranking, naming each problem, and posts nothing", async () => {
    const runner = fakeGh("");
    const { context, readFile } = contextFor(runner);
    readFile.mockResolvedValueOnce(
      JSON.stringify({
        products: {
          "Rebuild the box": { value: 4, timeCriticality: "normal" },
        },
        capabilities: {},
      }),
    );

    await expect(rankingAskCommand.run(context)).rejects.toThrow(
      /products\.Rebuild the box\.value is 4/,
    );
    expect(runner).not.toHaveBeenCalled();
  });
});

describe("plan ranking-ask: the post", () => {
  it("posts one item on the owner-items issue, signed with the main session's sender line", async () => {
    const runner = fakeGh("");
    const { context, stdout } = contextFor(runner);

    const code = await rankingAskCommand.run(context);

    expect(code).toBe(0);
    const post = runner.mock.calls.find(
      (call) => call[1][0] === "issue" && call[1][1] === "comment",
    );
    expect(post?.[1]).toEqual([
      "issue",
      "comment",
      "1923",
      "--repo",
      REPO,
      "--body-file",
      "-",
    ]);
    expect(
      post?.[2]?.input?.startsWith(
        "sender: the main session (plan ranking-ask)\n",
      ),
    ).toBe(true);
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining(`Posted the ranking item on #1923: ${URL}`),
    );
  });

  it("signs the post with a pane's sender line when a pane asks", async () => {
    const runner = fakeGh("");
    const { context } = contextFor(
      runner,
      { ranking: "proposal.yaml" },
      false,
      {
        KORE_ROLE: "writer",
        KORE_AGENT: "fix-x",
      },
    );

    await rankingAskCommand.run(context);

    const post = runner.mock.calls.find((call) => call[1][1] === "comment");
    expect(
      post?.[2]?.input?.startsWith("sender: writer fix-x (plan ranking-ask)\n"),
    ).toBe(true);
  });
});

describe("plan ranking-ask: a rerun", () => {
  it("updates the item it posted instead of posting a second one", async () => {
    const runner = fakeGh("42\n");
    const { context, stdout } = contextFor(runner);

    const code = await rankingAskCommand.run(context);

    expect(code).toBe(0);
    const calls = ghCalls(runner);
    expect(calls.some((args) => args[1] === "comment")).toBe(false);
    expect(
      calls.some(
        (args) =>
          args.includes("--method") &&
          args.includes(`repos/${REPO}/issues/comments/42`),
      ),
    ).toBe(true);
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining("Updated the ranking item on #1923"),
    );
  });
});

describe("plan ranking-ask: failures and output", () => {
  it("refuses two items on the owner-items issue and changes neither", async () => {
    const runner = fakeGh("42\n43\n");
    const { context } = contextFor(runner);

    await expect(rankingAskCommand.run(context)).rejects.toThrow(
      /#issuecomment-42, #issuecomment-43/,
    );
    const calls = ghCalls(runner);
    expect(calls.some((args) => args[1] === "comment")).toBe(false);
    expect(calls.some((args) => args.includes("--method"))).toBe(false);
  });

  it("names gh's cause and the fix when the post fails", async () => {
    const runner = fakeGh("", { code: 1, stdout: "", stderr: "HTTP 403" });
    const { context } = contextFor(runner);

    await expect(rankingAskCommand.run(context)).rejects.toThrow(
      /gh issue comment failed for issue #1923: HTTP 403\. Check `gh auth status`/,
    );
  });

  it("prints one JSON object with the action, the URL and the issue under --json", async () => {
    const runner = fakeGh("");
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
});
