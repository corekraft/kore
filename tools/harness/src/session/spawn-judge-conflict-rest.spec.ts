import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  JudgeError,
  originRepoOf,
  recordSendBackEvent,
  sendBackBody,
  sendBackLabel,
  trustOf,
} from "../judge/index.js";
import { signedBody } from "../sender/index.js";
import { judgeConflictRefusal } from "./spawn-judge-conflict.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  hasSentBack: vi.fn(() => false),
  originRepoOf: vi.fn(() => Promise.resolve("corekraft/kore")),
  recordSendBackEvent: vi.fn(() => Promise.resolve()),
  sendBackBody: vi.fn(),
  sendBackLabel: vi.fn(() => "LABEL @abc1234"),
  sendBackLedgerOf: vi.fn(() => Promise.resolve({ ledger: true })),
  trustOf: vi.fn(() => Promise.resolve(undefined)),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));

const HEAD = "abc1234def5678";

interface Done {
  code: number;
  stdout: string;
  stderr: string;
}

function deps(view: string) {
  return {
    env: {} as Record<string, string | undefined>,
    root: vi.fn(() => Promise.resolve("/main")),
    runner: {
      run: vi.fn(
        (_command: string, _args: string[], _options: { cwd: string }) =>
          Promise.resolve<Done>({ code: 0, stdout: view, stderr: "gh broke" }),
      ),
    },
    stderr: vi.fn<(text: string) => void>(),
    fs: {} as never,
    clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
    ids: {} as never,
  };
}

function viewOf(mergeable: string): string {
  return JSON.stringify({ headRefOid: HEAD, mergeable, comments: [] });
}

function postsOf(d: ReturnType<typeof deps>): unknown[][] {
  return d.runner.run.mock.calls.filter(
    ([, args]) => args[0] === "pr" && args[1] === "comment",
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sendBackBody).mockReturnValue("BODY");
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED" });
  vi.mocked(originRepoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(sendBackLabel).mockReturnValue("LABEL @abc1234");
});

describe("session spawn refuses with the cause when the comments cannot be read while the trust is on", () => {
  const readWith = async (api: Done) => {
    const d = deps(viewOf("CONFLICTING"));
    d.runner.run.mockImplementation(async (_command, args) =>
      args[0] === "api"
        ? api
        : { code: 0, stdout: viewOf("CONFLICTING"), stderr: "" },
    );
    vi.mocked(trustOf).mockResolvedValueOnce({ owner: "junners" });
    return { d, refusal: await judgeConflictRefusal(d, "judge", "42") };
  };

  it("names gh's error and posts no send-back when the REST read fails", async () => {
    const { d, refusal } = await readWith({
      code: 1,
      stdout: "",
      stderr: "HTTP 403: rate limit exceeded",
    });

    expect(refusal?.error).toBe(
      "gh could not read the comments on the pull request given to --pr 42: HTTP 403: rate limit exceeded. Check `gh auth status` and the number given to --pr, then rerun `harness session spawn --role judge`.",
    );
    expect(postsOf(d)).toEqual([]);
    expect(recordSendBackEvent).not.toHaveBeenCalled();
  });

  it("says gh printed no error text when gh fails with an empty stderr", async () => {
    const { d, refusal } = await readWith({
      code: 1,
      stdout: "",
      stderr: "  ",
    });

    expect(refusal?.error).toBe(
      "gh could not read the comments on the pull request given to --pr 42: gh printed no error text. Check `gh auth status` and the number given to --pr, then rerun `harness session spawn --role judge`.",
    );
    expect(postsOf(d)).toEqual([]);
  });

  it("says the output was not a comment list when gh exits 0 with unreadable output", async () => {
    const { d, refusal } = await readWith({
      code: 0,
      stdout: "not json",
      stderr: "",
    });

    expect(refusal?.error).toContain(
      "gh printed output that is not a comment list",
    );
    expect(postsOf(d)).toEqual([]);
  });
});

describe("session spawn prints the left-out send-back while the trust is on", () => {
  it("prints the left-out notice for a send-back from an outside account", async () => {
    const rows = [
      {
        body: "Sent back by the judge: too slow",
        created_at: "2026-12-24T00:00:00Z",
        user: { login: "someone", type: "User" },
      },
    ];
    const d = deps(viewOf("CONFLICTING"));
    d.runner.run.mockImplementation(async (_command, args) => ({
      code: 0,
      stdout:
        args[0] === "api" ? JSON.stringify([rows]) : viewOf("CONFLICTING"),
      stderr: "",
    }));
    vi.mocked(trustOf).mockResolvedValueOnce({ owner: "junners" });

    await judgeConflictRefusal(d, "judge", "42");

    expect(d.stderr).toHaveBeenCalledWith(
      "Left out 1 comment on PR #42 that starts like a send-back, because its author is not trusted (marker-known-authors).\n",
    );
  });
});

describe("session spawn refuses with the trust read's own error when the trust read fails", () => {
  it("posts nothing and records no send-back event", async () => {
    const d = deps(viewOf("CONFLICTING"));
    d.runner.run.mockImplementation(async () => ({
      code: 0,
      stdout: viewOf("CONFLICTING"),
      stderr: "",
    }));
    vi.mocked(trustOf).mockRejectedValueOnce(
      new JudgeError("No ownerLogin is set in .claude/harness.json."),
    );

    const refusal = await judgeConflictRefusal(d, "judge", "42");

    expect(refusal?.error).toBe(
      "No ownerLogin is set in .claude/harness.json.",
    );
    expect(postsOf(d)).toEqual([]);
    expect(recordSendBackEvent).not.toHaveBeenCalled();
  });
});
