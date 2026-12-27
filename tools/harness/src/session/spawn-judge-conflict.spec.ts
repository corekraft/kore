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
import { overlay, testHarness } from "../testing/index.js";
import { FAILED } from "./output.js";
import { CONFLICT_TEXT, judgeConflictRefusal } from "./spawn-judge-conflict.js";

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

const HEAD = "abc1234def5678";
const LEDGER = { ledger: true };
const RERUN = "harness session spawn --role judge";

interface Done {
  code: number;
  stdout: string;
  stderr: string;
}

type Run = (
  command: string,
  args: string[],
  options: { cwd: string },
) => Promise<Done>;

function deps(view: string, code = 0) {
  return {
    env: {} as Record<string, string | undefined>,
    root: vi.fn(() => Promise.resolve("/main")),
    runner: {
      run: vi.fn<Run>(() =>
        Promise.resolve({ code, stdout: view, stderr: "gh broke" }),
      ),
    },
    stderr: vi.fn<(text: string) => void>(),
    fs: {} as never,
    clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
    ids: {} as never,
  };
}

function viewOf(mergeable: string, bodies: string[] = []): string {
  return JSON.stringify({
    headRefOid: HEAD,
    mergeable,
    comments: bodies.map((body) => ({ body })),
  });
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

describe("session spawn starts a judge whose merge state is not a conflict", () => {
  it("starts the judge without posting when the pull request is mergeable", async () => {
    const d = deps(viewOf("MERGEABLE"));

    expect(await judgeConflictRefusal(d, "judge", "7")).toBeUndefined();
    expect(postsOf(d)).toEqual([]);
    expect(recordSendBackEvent).not.toHaveBeenCalled();
  });

  it("starts the judge without posting when the merge state is unknown", async () => {
    const d = deps(viewOf("UNKNOWN"));

    expect(await judgeConflictRefusal(d, "judge", "7")).toBeUndefined();
    expect(postsOf(d)).toEqual([]);
    expect(d.stderr).not.toHaveBeenCalled();
  });

  it("starts the judge with a warning, and posts nothing, when gh cannot read the merge state", async () => {
    const d = deps("", 1);

    expect(await judgeConflictRefusal(d, "judge", "7")).toBeUndefined();
    expect(postsOf(d)).toEqual([]);
    expect(d.stderr).toHaveBeenCalledExactlyOnceWith(
      "Could not read the merge state of the pull request given to --pr 7 (gh broke), so the judge starts without the conflict check. Check `gh auth status` and the number given to --pr.\n",
    );
  });

  it("starts the judge with a warning when gh prints a view that is not JSON", async () => {
    const d = deps("not json");

    expect(await judgeConflictRefusal(d, "judge", "7")).toBeUndefined();
    expect(d.stderr).toHaveBeenCalledOnce();
  });
});

describe("session spawn reads the merge state only for a judge given a pull request", () => {
  it("reads the named pull request's head, merge state and comments through gh, in the origin repository", async () => {
    const d = deps(viewOf("MERGEABLE"));

    await judgeConflictRefusal(d, "judge", "7");

    expect(d.runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      [
        "pr",
        "view",
        "7",
        "--repo",
        "corekraft/kore",
        "--json",
        "headRefOid,mergeable,comments",
      ],
      { cwd: "/main" },
    );
  });

  it("reads nothing for a judge spawned without a pull request", async () => {
    const d = deps(viewOf("CONFLICTING"));

    expect(await judgeConflictRefusal(d, "judge", undefined)).toBeUndefined();
    expect(d.runner.run).not.toHaveBeenCalled();
  });

  it("reads nothing for a role other than judge, even with a pull request", async () => {
    const d = deps(viewOf("CONFLICTING"));

    expect(await judgeConflictRefusal(d, "writer", "7")).toBeUndefined();
    expect(d.runner.run).not.toHaveBeenCalled();
  });
});

describe("session spawn posts the conflict send-back for every session", () => {
  it("posts the conflict for a product-lead session with the judge-role-check flag on", async () => {
    const { deps: checkout } = testHarness({
      files: {
        "/repo/.git/HEAD": "ref",
        "/repo/infra/environments/local/environment.yaml": overlay({
          "judge-role-check": true,
        }),
      },
    });
    const base = deps(viewOf("CONFLICTING"));
    const asLead = {
      ...base,
      fs: checkout.fs,
      bundleUrl: "file:///repo/skills/bin/harness.mjs",
      processes: {
        pid: 2,
        entry: async (pid: number) =>
          pid === 2
            ? { parent: 3, name: "node", program: "n" }
            : { parent: 0, name: "claude", program: "claude" },
        startValues: async () =>
          new Map([
            ["KORE_ROLE", "product-lead"],
            ["KORE_AGENT", "lead"],
          ]),
      },
    };

    const refusal = await judgeConflictRefusal(asLead, "judge", "7");

    expect(refusal).toEqual({ error: CONFLICT_TEXT, code: FAILED });
    expect(postsOf(base)).toHaveLength(1);
    expect(recordSendBackEvent).toHaveBeenCalledOnce();
  });
});
