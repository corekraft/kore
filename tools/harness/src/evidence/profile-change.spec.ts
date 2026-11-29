// changeOf reads a pull request's change from its changed paths, and reads its diff only for a
// docs-only change (ADR 0195, #2405). Every collaborator with behaviour is mocked: the path and diff
// readers in doc-change.ts, and gh, which is a fake runner.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { isDocPath, structuralIn } from "./doc-change.js";
import { changeOf } from "./profile.js";
import { FakeRunner } from "./write-support.js";

// The judge barrel loads every judge module; the unit takes only its error class (#2381).
vi.mock("../judge/index.js", () => ({
  JudgeError: class JudgeFault extends Error {},
  parseDeclaration: vi.fn(),
}));
vi.mock("./doc-change.js", () => ({
  isDocPath: vi.fn(),
  structuralIn: vi.fn(),
}));

const INPUT = { pr: 12, repo: "corekraft/kore", root: "/repo" };
const NONE = { docsOnly: false, structural: false };
const DIFF = "diff --git a/README.md b/README.md\n+Some prose.";

const diffRunner = (stdout: string, code = 0): FakeRunner =>
  new FakeRunner([
    {
      match: (command, args) =>
        command === "gh" && args[0] === "pr" && args[1] === "diff",
      result: { stdout, code, stderr: code === 0 ? "" : "HTTP 502" },
    },
  ]);

beforeEach(() => {
  vi.mocked(isDocPath).mockReturnValue(true);
  vi.mocked(structuralIn).mockReturnValue(false);
});

describe("changeOf reads no change from a pull request with no changed path", () => {
  it("reads no change, and fetches no diff, when the PR has no changed path", async () => {
    const runner = diffRunner("");
    expect(await changeOf(runner, INPUT, [])).toEqual(NONE);
    expect(runner.calls).toHaveLength(0);
    expect(isDocPath).not.toHaveBeenCalled();
  });
});

describe("changeOf reads a change that is not docs-only, and fetches no diff for it", () => {
  it("reads no docs-only change, and fetches no diff, when one changed path is not documentation", async () => {
    vi.mocked(isDocPath).mockImplementation((path) => path === "docs/index.md");
    const runner = diffRunner("");
    expect(
      await changeOf(runner, INPUT, [
        "docs/index.md",
        "tools/harness/src/evidence/profile.ts",
      ]),
    ).toEqual(NONE);
    expect(runner.calls).toHaveLength(0);
    expect(structuralIn).not.toHaveBeenCalled();
  });
});

describe("changeOf fails closed when gh may have cut the PR's changed paths short", () => {
  const paths = (count: number): string[] =>
    Array.from({ length: count }, (_, index) => `docs/page-${index}.md`);

  it("reads no docs-only change, and fetches no diff, when the PR lists 100 paths, gh's cap, since a code path may lie past it", async () => {
    const runner = diffRunner(DIFF);
    expect(await changeOf(runner, INPUT, paths(100))).toEqual(NONE);
    expect(runner.calls).toHaveLength(0);
    expect(isDocPath).not.toHaveBeenCalled();
  });

  it("still reads a docs-only change of 99 paths, one under the cap", async () => {
    const runner = diffRunner(DIFF);
    expect(await changeOf(runner, INPUT, paths(99))).toEqual({
      docsOnly: true,
      structural: false,
    });
  });
});

describe("changeOf reads a docs-only change, and reads its structure from the diff", () => {
  it("reads a docs-only change with no structure when every path is documentation and the diff is not structural", async () => {
    const runner = diffRunner(DIFF);
    expect(
      await changeOf(runner, INPUT, ["README.md", "docs/index.md"]),
    ).toEqual({ docsOnly: true, structural: false });
    expect(runner.calls[0]).toMatchObject({
      command: "gh",
      args: ["pr", "diff", "12", "--repo", "corekraft/kore"],
      options: { cwd: "/repo" },
    });
    expect(structuralIn).toHaveBeenCalledWith(DIFF);
  });

  it("reads a docs-only change that alters a plan's structure as structural", async () => {
    vi.mocked(structuralIn).mockReturnValue(true);
    const runner = diffRunner(DIFF);
    expect(
      await changeOf(runner, INPUT, ["infra/plans/18-product-lanes.md"]),
    ).toEqual({
      docsOnly: true,
      structural: true,
    });
  });

  it("refuses, naming the PR, when gh cannot read its diff", async () => {
    const runner = diffRunner("", 1);
    await expect(changeOf(runner, INPUT, ["README.md"])).rejects.toThrow(
      JudgeError,
    );
    await expect(changeOf(runner, INPUT, ["README.md"])).rejects.toThrow(
      /gh pr diff failed for PR #12/,
    );
    expect(structuralIn).not.toHaveBeenCalled();
  });

  it("advises a rerun that fits either caller, harness pr evidence or harness judge precheck", async () => {
    const runner = diffRunner("", 1);
    const refusal = changeOf(runner, INPUT, ["README.md"]);
    await expect(refusal).rejects.toThrow(
      /then rerun harness pr evidence 12, or harness judge precheck 12 when the judge read it/,
    );
  });
});
