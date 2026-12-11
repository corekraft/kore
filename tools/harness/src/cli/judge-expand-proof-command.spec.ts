import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError, localFlagOn } from "../judge/index.js";
import { signedBody } from "../sender/index.js";
import { contextOf, JUDGE_ENV, REPO, ROOT } from "./judge-command-support.js";
import { expandProofCommand } from "./judge-expand-proof-command.js";
import { flagRefusals } from "./judge-expand-proof-flags.js";
import { expandProofRefusals } from "./judge-expand-proof-facts.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";

vi.mock("./judge-expand-proof-facts.js", () => ({
  expandProofRefusals: vi.fn(),
}));
vi.mock("./judge-expand-proof-flags.js", () => ({
  flagRefusals: vi.fn(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  localFlagOn: vi.fn(),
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
const OFF_REFUSAL =
  "The judge-expand-proof flag is off in the local overlay, so judge expand-proof posts nothing. Only `harness flag activate` turns it on, after its local verification is recorded on main; then rerun `harness judge expand-proof 42`.";

function setup(json = false) {
  const { context, run, stdout } = contextOf("42", {}, json);
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(signedBody).mockReturnValue({ body: SIGNED });
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(expandProofRefusals).mockResolvedValue([]);
  vi.mocked(flagRefusals).mockResolvedValue([]);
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

beforeEach(() => {
  vi.resetAllMocks();
});

describe("judge expand-proof posts the proof on the expand PR", () => {
  it("posts the bare proof line on the expand PR once every fact holds", async () => {
    const { context, run } = setup();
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

  it("prints the posted proof as one JSON object under --json", async () => {
    const { context, stdout } = setup(true);
    expect(await expandProofCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith('{"expandPr":42,"posted":true}\n');
  });

  it("refuses to post when the pane's sender line cannot be signed", async () => {
    const { context, run } = setup();
    vi.mocked(signedBody).mockReturnValue({ error: "no sender line" });
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(postedOf(run)).toBe(false);
    expect(errorOf()).toBe("no sender line");
  });

  it("refuses, naming the expand PR, when gh rejects the comment", async () => {
    const { context, run } = setup();
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "forbidden" });
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(errorOf()).toBe(
      "gh pr comment failed for the expand PR: forbidden. Check `gh auth status` and the PR number, then rerun `harness judge expand-proof 42`.",
    );
  });
});

describe("judge expand-proof posts nothing unless every fact is read and holds", () => {
  it("posts nothing and names the failed check when the check fact fails", async () => {
    const { context, run } = setup();
    vi.mocked(expandProofRefusals).mockResolvedValue([
      "the check run named check on merge commit abc123 of the expand PR did not succeed; rerun the failed check on merge commit abc123, and the proof stays refused if it fails again.",
    ]);
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(postedOf(run)).toBe(false);
    expect(errorOf()).toBe(
      "Expand proof refused, so nothing was posted. the check run named check on merge commit abc123 of the expand PR did not succeed; rerun the failed check on merge commit abc123, and the proof stays refused if it fails again.",
    );
  });

  it("posts nothing and names the flag when a flag it adds has no confirmed local verification", async () => {
    const { context, run } = setup();
    vi.mocked(flagRefusals).mockResolvedValue([
      "flag new-flag, added to infra/catalog/flags.yaml by the expand PR, has no confirmed local verification outcome on main. Record one with `harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag new-flag --environment local`, merge it to main, then rerun `harness judge expand-proof 42`.",
    ]);
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(postedOf(run)).toBe(false);
    expect(errorOf()).toBe(
      "Expand proof refused, so nothing was posted. flag new-flag, added to infra/catalog/flags.yaml by the expand PR, has no confirmed local verification outcome on main. Record one with `harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag new-flag --environment local`, merge it to main, then rerun `harness judge expand-proof 42`.",
    );
  });

  it("lists the check and flag refusals together, so the judge sees every failed fact", async () => {
    const { context } = setup();
    vi.mocked(expandProofRefusals).mockResolvedValue(["check refusal."]);
    vi.mocked(flagRefusals).mockResolvedValue(["flag refusal."]);
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(errorOf()).toBe(
      "Expand proof refused, so nothing was posted. check refusal. flag refusal.",
    );
  });

  it("posts nothing when the flag catalog patch cannot be read, and names the reason", async () => {
    const { context, run } = setup();
    vi.mocked(flagRefusals).mockResolvedValue([
      "GitHub gave no readable patch for infra/catalog/flags.yaml, so the flags it adds cannot be read. A diff GitHub omits is too large to read. Check `gh auth status`, then rerun `harness judge expand-proof 42`.",
    ]);
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(postedOf(run)).toBe(false);
    expect(errorOf()).toContain("GitHub gave no readable patch");
  });

  it("posts nothing when the flag reader cannot read main, even though every other fact holds", async () => {
    const { context, run } = setup();
    vi.mocked(flagRefusals).mockRejectedValue(
      new JudgeError("gh api failed for the expand PR"),
    );
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(postedOf(run)).toBe(false);
    expect(errorOf()).toBe("gh api failed for the expand PR");
  });

  it("posts nothing when gh cannot read the expand PR", async () => {
    const { context, run } = setup();
    vi.mocked(expandProofRefusals).mockRejectedValue(
      new JudgeError("gh pr view failed for the expand PR"),
    );
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(postedOf(run)).toBe(false);
    expect(errorOf()).toBe("gh pr view failed for the expand PR");
  });
});

describe("judge expand-proof refuses while its flag is off", () => {
  it("refuses, naming the flag and its activation, and reads no fact and posts nothing", async () => {
    const { context, run } = setup();
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await expandProofCommand.run(context)).toBe(1);
    expect(expandProofRefusals).not.toHaveBeenCalled();
    expect(flagRefusals).not.toHaveBeenCalled();
    expect(postedOf(run)).toBe(false);
    expect(errorOf()).toBe(OFF_REFUSAL);
  });
});
