import { beforeEach, describe, expect, it, vi } from "vitest";
import { proofEnvironments, readOverlay } from "../flag/index.js";
import { JudgeError, localFlagOn } from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { expandProofCommands } from "./judge-expand-proof-command.js";
import { expandProofRefusals } from "./judge-expand-proof-facts.js";
import { flagRefusals } from "./judge-expand-proof-flags.js";
import { JUDGE_ENV, REPO, ROOT, contextOf } from "./judge-command-support.js";
import { FAILED, repoOf } from "./judge-shared.js";

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  proofEnvironments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  localFlagOn: vi.fn(),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));
vi.mock("./judge-expand-proof-facts.js", () => ({
  expandProofRefusals: vi.fn(),
}));
vi.mock("./judge-expand-proof-flags.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-expand-proof-flags.js")>()),
  flagRefusals: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  repoOf: vi.fn(),
}));

const MAIN = "/main";
const FLAG = "judge-expand-proof";
const NAMES = ["local", "k3d-kore-local"];
const OVERLAY = {} as Awaited<ReturnType<typeof readOverlay>>;
const command = expandProofCommands["expand-proof"];

function commentsOf(
  ...comments: { login: string; type: string; body: string }[]
): {
  code: number;
  stdout: string;
  stderr: string;
} {
  return {
    code: 0,
    stdout: JSON.stringify([
      comments.map((c) => ({
        user: { login: c.login, type: c.type },
        body: c.body,
        created_at: "2026-01-02T04:00:00Z",
      })),
    ]),
    stderr: "",
  };
}

const NO_COMMENTS = commentsOf();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(readOverlay).mockResolvedValue(OVERLAY);
  vi.mocked(proofEnvironments).mockResolvedValue(NAMES);
  vi.mocked(expandProofRefusals).mockResolvedValue([]);
  vi.mocked(flagRefusals).mockResolvedValue({ kind: "passed" });
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED" });
});

describe("harness judge expand-proof posts the proof when every fact passes", () => {
  it("posts Expand proof: #42 as a signed comment on expand PR 42", async () => {
    const { context, run, stdout } = contextOf("42");
    run.mockResolvedValueOnce(NO_COMMENTS);

    expect(await command?.run(context)).toBe(0);
    expect(signedBody).toHaveBeenCalledWith(
      JUDGE_ENV,
      "judge expand-proof",
      "Expand proof: #42",
    );
    expect(run).toHaveBeenLastCalledWith(
      "gh",
      ["pr", "comment", "42", "--repo", REPO, "--body", "SIGNED"],
      { cwd: ROOT },
    );
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      "posted: Expand proof: #42 on expand PR #42\n",
    );
  });

  it("reads the facts and the flags of expand PR 42 in the origin repository, with the names of local", async () => {
    const { context, run } = contextOf("42");
    run.mockResolvedValueOnce(NO_COMMENTS);
    await command?.run(context);
    expect(expandProofRefusals).toHaveBeenCalledWith(
      expect.any(Function),
      REPO,
      42,
    );
    expect(flagRefusals).toHaveBeenCalledWith(
      expect.any(Function),
      REPO,
      42,
      NAMES,
    );
  });
});

describe("harness judge expand-proof posts once, not on every rerun", () => {
  it("skips the post, and says it is already posted, when the judge already posted the proof line", async () => {
    const { context, run, stdout } = contextOf("42");
    run.mockResolvedValueOnce(
      commentsOf({
        login: "kore-judge",
        type: "Bot",
        body: "sender: judge expand-proof\nExpand proof: #42",
      }),
    );

    expect(await command?.run(context)).toBe(0);
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      ["api", `repos/${REPO}/issues/42/comments`, "--paginate", "--slurp"],
      { cwd: ROOT },
    );
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      "already posted: Expand proof: #42 on expand PR #42\n",
    );
  });

  it("posts when the proof line comes from a login that is not the judge, so a writer's line does not stop the judge", async () => {
    const { context, run, stdout } = contextOf("42");
    run.mockResolvedValueOnce(
      commentsOf({ login: "junners", type: "User", body: "Expand proof: #42" }),
    );

    expect(await command?.run(context)).toBe(0);
    expect(run).toHaveBeenLastCalledWith(
      "gh",
      ["pr", "comment", "42", "--repo", REPO, "--body", "SIGNED"],
      { cwd: ROOT },
    );
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      "posted: Expand proof: #42 on expand PR #42\n",
    );
  });

  it("names the unreadable comments and posts nothing when gh's answer is not JSON", async () => {
    const { context, run, stderr } = contextOf("42");
    run.mockResolvedValueOnce({ code: 0, stdout: "not json", stderr: "" });

    expect(await command?.run(context)).toBe(FAILED);
    expect(run).toHaveBeenCalledOnce();
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      "gh returned unreadable output for the comments of expand PR #42. Check `gh auth status`, then rerun `harness judge expand-proof 42`.\n",
    );
  });
});

describe("harness judge expand-proof counts a proof line only from the judge's Bot account", () => {
  it("posts when the proof line comes from a User account named kore-judge, since only the judge's Bot account counts", async () => {
    const { context, run, stdout } = contextOf("42");
    run.mockResolvedValueOnce(
      commentsOf({
        login: "kore-judge",
        type: "User",
        body: "Expand proof: #42",
      }),
    );

    expect(await command?.run(context)).toBe(0);
    expect(run).toHaveBeenLastCalledWith(
      "gh",
      ["pr", "comment", "42", "--repo", REPO, "--body", "SIGNED"],
      { cwd: ROOT },
    );
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      "posted: Expand proof: #42 on expand PR #42\n",
    );
  });

  it("posts when the proof line's author carries no account type, since the judge needs a Bot type", async () => {
    const { context, run } = contextOf("42");
    run.mockResolvedValueOnce(
      commentsOf({ login: "kore-judge", type: "", body: "Expand proof: #42" }),
    );

    expect(await command?.run(context)).toBe(0);
    expect(run).toHaveBeenLastCalledWith(
      "gh",
      ["pr", "comment", "42", "--repo", REPO, "--body", "SIGNED"],
      { cwd: ROOT },
    );
  });
});

describe("harness judge expand-proof posts nothing when a fact refuses", () => {
  it("prints each refusal of an expand fact, and posts no comment", async () => {
    vi.mocked(expandProofRefusals).mockResolvedValue([
      "a.ts, added by expand PR #42, is not on main. Restore it on main, then check expand PR #42 again.",
    ]);
    const { context, run, stdout } = contextOf("42");

    expect(await command?.run(context)).toBe(FAILED);
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      "refused: a.ts, added by expand PR #42, is not on main. Restore it on main, then check expand PR #42 again.\nnothing was posted on expand PR #42.\n",
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("prints the unverified-flag refusal, which names harness judge expand-proof, and posts no comment", async () => {
    vi.mocked(flagRefusals).mockResolvedValue({
      kind: "unverified",
      names: ["new-flag"],
    });
    const { context, run, stdout } = contextOf("42");

    expect(await command?.run(context)).toBe(FAILED);
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      "refused: flag new-flag, added to infra/catalog/flags.yaml by expand PR #42, has no confirmed local verification outcome on main. Record one with `harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag new-flag --environment local --evidence <run> --summary <text> --path <flagged path>`, merge it to main, then rerun `harness judge expand-proof 42`.\nnothing was posted on expand PR #42.\n",
    );
    expect(run).not.toHaveBeenCalled();
  });
});

describe("harness judge expand-proof posts nothing when a reader cannot read a fact", () => {
  it("names the unreadable answer and posts no comment", async () => {
    vi.mocked(expandProofRefusals).mockRejectedValue(
      new JudgeError(
        "gh returned unreadable output for the PR of expand PR #42. Check `gh auth status`, then check expand PR #42 again.",
      ),
    );
    const { context, run, stdout, stderr } = contextOf("42");

    expect(await command?.run(context)).toBe(FAILED);
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      "gh returned unreadable output for the PR of expand PR #42. Check `gh auth status`, then check expand PR #42 again.\n",
    );
    expect(stdout).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("names the gh call and the command to rerun when a read of GitHub fails", async () => {
    vi.mocked(expandProofRefusals).mockImplementation(async (api) => {
      await api(["api", "repos/x"]);
      return [];
    });
    const { context, run, stderr, stdout } = contextOf("42");
    run.mockResolvedValueOnce({
      code: 1,
      stdout: "",
      stderr: "gh: Not Found (HTTP 404)\n",
    });

    expect(await command?.run(context)).toBe(FAILED);
    expect(run).toHaveBeenCalledWith("gh", ["api", "repos/x"], { cwd: ROOT });
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      "gh api repos/x failed: gh: Not Found (HTTP 404). Check `gh auth status` and the PR number, then rerun `harness judge expand-proof 42`.\n",
    );
    expect(stdout).not.toHaveBeenCalled();
  });

  it("names the failed post and the command to rerun when gh pr comment fails", async () => {
    const { context, run, stderr } = contextOf("42");
    run.mockResolvedValueOnce(NO_COMMENTS);
    run.mockResolvedValueOnce({ code: 1, stdout: "", stderr: "HTTP 502\n" });

    expect(await command?.run(context)).toBe(FAILED);
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      "gh pr comment failed for expand PR #42: HTTP 502. Check `gh auth status` and the PR number, then rerun `harness judge expand-proof 42`.\n",
    );
  });
});

describe("harness judge expand-proof is refused while its flag is off", () => {
  it("names the flag and reads nothing, when judge-expand-proof is off in the local overlay", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    const { context, run, stderr } = contextOf("42");

    expect(await command?.run(context)).toBe(FAILED);
    expect(localFlagOn).toHaveBeenCalledWith(undefined, MAIN, FLAG);
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      "The judge-expand-proof flag is off in the local overlay, so no expand proof was posted. Turn it on after its local outcome is recorded, with `harness flag activate`.\n",
    );
    expect(expandProofRefusals).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses, and reads nothing, when the main checkout cannot be found to read the flag", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);
    const { context, stderr } = contextOf("42");

    expect(await command?.run(context)).toBe(FAILED);
    expect(localFlagOn).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Cannot find the main checkout"),
    );
  });
});

describe("harness judge expand-proof declares its effect", () => {
  it("declares that it writes one comment on the expand PR and takes no option", () => {
    expect(command?.help.effects.kind).toBe("mutates");
    expect(command?.options).toEqual({});
  });
});
