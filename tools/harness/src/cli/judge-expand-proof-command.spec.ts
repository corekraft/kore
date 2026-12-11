import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { signedBody } from "../sender/index.js";
import { contextOf, JUDGE_ENV, REPO, ROOT } from "./judge-command-support.js";
import { expandProofCommand } from "./judge-expand-proof-command.js";
import { expandProofRefusals } from "./judge-expand-proof-facts.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";

vi.mock("./judge-expand-proof-facts.js", () => ({
  expandProofRefusals: vi.fn(),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  failed: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));

const SIGNED = "SIGNED";

function setup(json = false) {
  const { context, run, stdout } = contextOf("42", {}, json);
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(signedBody).mockReturnValue({ body: SIGNED });
  vi.mocked(failed).mockReturnValue(1);
  return { context, run, stdout };
}

function postedOf(run: ReturnType<typeof setup>["run"]): boolean {
  return run.mock.calls.some(([, args]) =>
    (args as string[]).includes("comment"),
  );
}

function errorOf(): string {
  const [, error] = vi.mocked(failed).mock.calls[0] ?? [];
  return (error as Error).message;
}

describe("judge expand-proof posts the proof on the expand PR", () => {
  it("posts the bare proof line on the expand PR once every fact holds", async () => {
    const { context, run } = setup();
    vi.mocked(expandProofRefusals).mockResolvedValue([]);
    expect(await expandProofCommand.run(context)).toBe(0);
    expect(signedBody).toHaveBeenCalledWith(
      JUDGE_ENV,
      "judge expand-proof",
      "Expand proof: #42",
    );
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "comment", "42", "--repo", REPO, "--body", SIGNED],
      { cwd: ROOT },
    );
  });

  it("posts nothing and refuses, naming the failed fact, when a fact fails", async () => {
    const { context, run } = setup();
    vi.mocked(expandProofRefusals).mockResolvedValue([
      "the check run named check on merge commit abc123 of expand PR #42 did not succeed; fix it on main.",
    ]);
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(postedOf(run)).toBe(false);
    expect(errorOf()).toContain("did not succeed");
  });

  it("posts nothing and refuses when gh cannot read the expand PR", async () => {
    const { context, run } = setup();
    vi.mocked(expandProofRefusals).mockRejectedValue(
      new JudgeError("gh pr view failed for expand PR #42"),
    );
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(postedOf(run)).toBe(false);
    expect(errorOf()).toContain("gh pr view failed for expand PR #42");
  });

  it("refuses to post when the pane's sender line cannot be signed", async () => {
    const { context, run } = setup();
    vi.mocked(expandProofRefusals).mockResolvedValue([]);
    vi.mocked(signedBody).mockReturnValue({ error: "no sender line" });
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(postedOf(run)).toBe(false);
    expect(errorOf()).toContain("no sender line");
  });

  it("refuses, naming the expand PR, when gh rejects the comment", async () => {
    const { context, run } = setup();
    vi.mocked(expandProofRefusals).mockResolvedValue([]);
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "forbidden" });
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(errorOf()).toContain("gh pr comment failed for expand PR #42");
  });

  it("prints the posted proof as one JSON object under --json", async () => {
    const { context, stdout } = setup(true);
    vi.mocked(expandProofRefusals).mockResolvedValue([]);
    expect(await expandProofCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith('{"expandPr":42,"posted":true}\n');
  });
});
