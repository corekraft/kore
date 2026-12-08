import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  JudgeError,
  gatherReleaseFacts,
  proveRelease,
} from "../judge/index.js";
import { contextOf, REPO, ROOT } from "./judge-command-support.js";
import { releaseProofCommands } from "./judge-release-proof-command.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  gatherReleaseFacts: vi.fn(),
  proveRelease: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  failed: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));

const FACTS = { repo: REPO } as Awaited<ReturnType<typeof gatherReleaseFacts>>;
const PASS = {
  ok: true,
  paths: [".release-please-manifest.json", "CHANGELOG.md"],
} as const;
const FAIL = { ok: false, rule: 7, reason: "the tag is gone" } as const;

const command = releaseProofCommands["release-proof"];

const apiGiven = async () => {
  const made = contextOf("42");
  await command?.run(made.context);
  const api = vi.mocked(gatherReleaseFacts).mock.calls[0]?.[0];
  return { ...made, api };
};

beforeEach(() => {
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(gatherReleaseFacts).mockResolvedValue(FACTS);
  vi.mocked(proveRelease).mockReturnValue(PASS);
});

describe("harness judge release-proof", () => {
  it("prints pass for a proven pull request of the origin repository", async () => {
    const { context, stdout } = contextOf("42");

    expect(await command?.run(context)).toBe(0);
    expect(gatherReleaseFacts).toHaveBeenCalledWith(
      expect.any(Function),
      REPO,
      42,
    );
    expect(proveRelease).toHaveBeenCalledWith(FACTS);
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      "pass: PR #42 holds only its release in .release-please-manifest.json and CHANGELOG.md\n",
    );
  });

  it("prints the first rule that fails, the next step, and exits 1", async () => {
    vi.mocked(proveRelease).mockReturnValue(FAIL);
    const { context, stdout } = contextOf("42");

    expect(await command?.run(context)).toBe(1);
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      "fail: PR #42, rule 7: the tag is gone\nnext: do not merge or release it, and do not edit it to fit the proof. Correct the cause, or ask for a decision on Plan 21: Undercurrent, the canary tenant (tracking) (https://github.com/corekraft/kore/issues/3481), then rerun `harness judge release-proof 42`.\n",
    );
  });

  it.each([
    [PASS, 0],
    [FAIL, 1],
  ])("prints %o as one JSON object under --json", async (proof, code) => {
    vi.mocked(proveRelease).mockReturnValue(proof);
    const { context, stdout } = contextOf("42", {}, true);

    expect(await command?.run(context)).toBe(code);
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      `${JSON.stringify({ pr: 42, ...proof })}\n`,
    );
  });
});

describe("the reads of harness judge release-proof", () => {
  it("reads through gh in the repository root and writes nothing itself", async () => {
    const { api, run } = await apiGiven();
    expect(run).not.toHaveBeenCalled();
    run.mockResolvedValueOnce({ code: 0, stdout: "answer", stderr: "" });

    expect(await api?.(["api", "repos/x", "--jq", ".sha"])).toBe("answer");
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      ["api", "repos/x", "--jq", ".sha"],
      { cwd: ROOT },
    );
  });

  it("names the failed read, with the gh message, and the command to rerun", async () => {
    const { api, run } = await apiGiven();
    run.mockResolvedValueOnce({
      code: 1,
      stdout: "",
      stderr: "gh: Not Found (HTTP 404)\n",
    });

    await expect(api?.(["api", "repos/x"])).rejects.toThrow(
      new JudgeError(
        "gh api repos/x failed: gh: Not Found (HTTP 404). Check `gh auth status` and the PR number, then rerun `harness judge release-proof 42`.",
      ),
    );
  });

  it("names the path of a failed raw file read, not its header flag", async () => {
    const { api, run } = await apiGiven();
    run.mockResolvedValueOnce({ code: 1, stdout: "", stderr: "HTTP 502\n" });

    await expect(
      api?.([
        "api",
        "-H",
        "Accept: application/vnd.github.raw",
        "repos/x/contents/CHANGELOG.md?ref=abc",
      ]),
    ).rejects.toThrow(
      new JudgeError(
        "gh api repos/x/contents/CHANGELOG.md?ref=abc failed: HTTP 502. Check `gh auth status` and the PR number, then rerun `harness judge release-proof 42`.",
      ),
    );
  });

  it("reports a failed read through the shared judge error path", async () => {
    const error = new JudgeError("no");
    vi.mocked(gatherReleaseFacts).mockRejectedValue(error);
    const { context, stdout } = contextOf("42");

    expect(await command?.run(context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(context, error);
    expect(stdout).not.toHaveBeenCalled();
  });

  it("declares that it only reads", () => {
    expect(command?.help.effects.kind).toBe("read-only");
    expect(command?.options).toEqual({});
  });
});
