import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasSentBack, sendBackBody } from "../judge/index.js";
import { signedBody } from "../sender/index.js";
import { FAILED } from "./output.js";
import { CONFLICT_TEXT, judgeConflictRefusal } from "./spawn-judge-conflict.js";

vi.mock("../judge/index.js", () => ({
  hasSentBack: vi.fn(() => false),
  sendBackBody: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));

const HEAD = "abc1234def5678";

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
      ["gh", ["pr", "comment", "7", "--body", "SIGNED"], { cwd: "/main" }],
    ]);
  });

  it("builds the send-back from the head the pull request names, with the text the ticket gives", async () => {
    await judgeConflictRefusal(deps(viewOf("CONFLICTING")), "judge", "7");

    expect(sendBackBody).toHaveBeenCalledExactlyOnceWith(CONFLICT_TEXT, HEAD);
    expect(CONFLICT_TEXT).toBe(
      "The branch conflicts with main. Merge `origin/main` into the branch, push, and rerun `harness pr evidence`.",
    );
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

  it("posts nothing on a rerun when the same send-back is already on the head, and still refuses", async () => {
    vi.mocked(hasSentBack).mockReturnValueOnce(true);
    const d = deps(viewOf("CONFLICTING", ["earlier comment"]));

    const refusal = await judgeConflictRefusal(d, "judge", "7");

    expect(refusal).toEqual({ error: CONFLICT_TEXT, code: FAILED });
    expect(hasSentBack).toHaveBeenCalledExactlyOnceWith(
      { comments: [{ body: "earlier comment" }], headSha: HEAD },
      CONFLICT_TEXT,
    );
    expect(postsOf(d)).toEqual([]);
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
  });
});

describe("session spawn starts a judge whose merge state is not a conflict", () => {
  it("starts the judge without posting when the pull request is mergeable", async () => {
    const d = deps(viewOf("MERGEABLE"));

    expect(await judgeConflictRefusal(d, "judge", "7")).toBeUndefined();
    expect(postsOf(d)).toEqual([]);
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
  it("reads the named pull request's head, merge state and comments through gh in the checkout", async () => {
    const d = deps(viewOf("MERGEABLE"));

    await judgeConflictRefusal(d, "judge", "7");

    expect(d.runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      ["pr", "view", "7", "--json", "headRefOid,mergeable,comments"],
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
