import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  JudgeError,
  hasSentBack,
  originRepoOf,
  recordSendBackEvent,
  sendBackBody,
  sendBackLabel,
  trustOf,
} from "../judge/index.js";
import { signedBody } from "../sender/index.js";
import { FAILED } from "./output.js";
import { CONFLICT_TEXT, judgeConflictRefusal } from "./spawn-judge-conflict.js";
import {
  HEAD,
  LEDGER,
  RERUN,
  deps,
  postsOf,
  viewOf,
} from "./spawn-judge-conflict-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  hasSentBack: vi.fn(() => false),
  originRepoOf: vi.fn(() => Promise.resolve("corekraft/kore")),
  recordSendBackEvent: vi.fn(() => Promise.resolve()),
  sendBackBody: vi.fn(),
  sendBackLabel: vi.fn(() => "LABEL @abc1234"),
  sendBackLedgerOf: vi.fn(() => Promise.resolve(LEDGER)),
  trustOf: vi.fn(() => Promise.resolve(undefined)),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));
vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sendBackBody).mockReturnValue("BODY");
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED" });
});

describe("session spawn refuses a judge for a conflicting pull request", () => {
  it("posts the send-back and refuses with the conflict text when the pull request conflicts with main", async () => {
    const d = deps(viewOf("CONFLICTING"));

    const refusal = await judgeConflictRefusal(d, "judge", "7");

    expect(refusal).toEqual({ error: CONFLICT_TEXT, code: FAILED });
    expect(postsOf(d)).toEqual([
      [
        "gh",
        ["pr", "comment", "7", "--repo", "corekraft/kore", "--body", "SIGNED"],
        { cwd: "/main" },
      ],
    ]);
  });

  it("signs the send-back with the sender line of session spawn, from the spawn environment", async () => {
    const d = deps(viewOf("CONFLICTING"));

    await judgeConflictRefusal(d, "judge", "7");

    expect(signedBody).toHaveBeenCalledExactlyOnceWith(
      d.env,
      "session spawn",
      "BODY",
    );
  });

  it("records the conflict send-back event through the shared recorder, under the judge's ledger", async () => {
    const d = deps(viewOf("CONFLICTING"));

    await judgeConflictRefusal(d, "judge", "7");

    expect(sendBackLabel).toHaveBeenCalledExactlyOnceWith(CONFLICT_TEXT, HEAD);
    expect(recordSendBackEvent).toHaveBeenCalledExactlyOnceWith(
      LEDGER,
      d.clock,
      { pr: 7, label: "LABEL @abc1234", category: "conflict" },
      RERUN,
    );
  });

  it("refuses without posting when the sender line cannot be built", async () => {
    vi.mocked(signedBody).mockReturnValue({
      error: "KORE_ROLE is set but KORE_AGENT is not set.",
    });
    const d = deps(viewOf("CONFLICTING"));

    const refusal = await judgeConflictRefusal(d, "judge", "7");

    expect(refusal).toEqual({
      error: "KORE_ROLE is set but KORE_AGENT is not set.",
      code: FAILED,
    });
    expect(postsOf(d)).toEqual([]);
  });

  it("names the pull request and the fix when gh cannot post the send-back", async () => {
    const d = deps(viewOf("CONFLICTING"));
    d.runner.run.mockResolvedValueOnce({
      code: 0,
      stdout: viewOf("CONFLICTING"),
      stderr: "",
    });
    d.runner.run.mockResolvedValueOnce({
      code: 1,
      stdout: "",
      stderr: "HTTP 403",
    });

    const refusal = await judgeConflictRefusal(d, "judge", "7");

    expect(refusal?.code).toBe(FAILED);
    expect(refusal?.error).toBe(
      "gh pr comment failed for the pull request given to --pr 7: HTTP 403. Check `gh auth status` and the number given to --pr, then rerun `harness session spawn --role judge`.",
    );
    expect(recordSendBackEvent).not.toHaveBeenCalled();
  });
});

describe("session spawn records the conflict and checks its origin", () => {
  it("builds the send-back from the head the pull request names, with the text the ticket gives", async () => {
    await judgeConflictRefusal(deps(viewOf("CONFLICTING")), "judge", "7");

    expect(sendBackBody).toHaveBeenCalledExactlyOnceWith(CONFLICT_TEXT, HEAD);
    expect(CONFLICT_TEXT).toBe(
      "The branch conflicts with main. Merge `origin/main` into the branch, push, and rerun `harness pr evidence`.",
    );
  });

  it("refuses with the ledger's rejection when the conflict send-back event is rejected", async () => {
    vi.mocked(recordSendBackEvent).mockRejectedValueOnce(
      new JudgeError(
        "The reason is on PR #7, but its ledger event was rejected.",
      ),
    );

    const refusal = await judgeConflictRefusal(
      deps(viewOf("CONFLICTING")),
      "judge",
      "7",
    );

    expect(refusal).toEqual({
      error: "The reason is on PR #7, but its ledger event was rejected.",
      code: FAILED,
    });
  });

  it("refuses without reading the pull request when the origin is not a GitHub repository", async () => {
    vi.mocked(originRepoOf).mockRejectedValueOnce(
      new JudgeError(
        "The main checkout's origin remote is not a GitHub repository.",
      ),
    );
    const d = deps(viewOf("CONFLICTING"));

    const refusal = await judgeConflictRefusal(d, "judge", "7");

    expect(refusal).toEqual({
      error: "The main checkout's origin remote is not a GitHub repository.",
      code: FAILED,
    });
    expect(d.runner.run).not.toHaveBeenCalled();
  });
});

describe("session spawn reads the comments with their author type when the trust is on", () => {
  it("hands hasSentBack the REST comments, with the author type, and the owner trust", async () => {
    const d = deps(viewOf("CONFLICTING"));
    const rows = [
      {
        body: "too slow",
        created_at: "2026-12-24T00:00:00Z",
        user: { login: "someone", type: "User" },
      },
    ];
    d.runner.run.mockImplementation(async (_command, args) => ({
      code: 0,
      stdout:
        args[0] === "api" ? JSON.stringify([rows]) : viewOf("CONFLICTING"),
      stderr: "",
    }));
    vi.mocked(trustOf).mockResolvedValueOnce({ owner: "junners" });

    await judgeConflictRefusal(d, "judge", "42");

    expect(hasSentBack).toHaveBeenCalledWith(
      {
        comments: [
          expect.objectContaining({ author: "someone", type: "User" }),
        ],
        headSha: HEAD,
      },
      CONFLICT_TEXT,
      { owner: "junners" },
    );
  });
});

describe("session spawn does not repost a conflict send-back on a rerun", () => {
  it("posts nothing on a rerun when the same send-back is already on the head, still records it, and still refuses", async () => {
    vi.mocked(hasSentBack).mockReturnValueOnce(true);
    const d = deps(viewOf("CONFLICTING", ["earlier comment"]));

    const refusal = await judgeConflictRefusal(d, "judge", "7");

    expect(refusal).toEqual({ error: CONFLICT_TEXT, code: FAILED });
    expect(hasSentBack).toHaveBeenCalledExactlyOnceWith(
      { comments: [{ body: "earlier comment" }], headSha: HEAD },
      CONFLICT_TEXT,
      undefined,
    );
    expect(postsOf(d)).toEqual([]);
    expect(recordSendBackEvent).toHaveBeenCalledOnce();
  });
});
