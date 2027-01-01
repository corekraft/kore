import { describe, expect, it, vi } from "vitest";
import { runQuickChecks } from "./quick-checks.js";
import { contextWith, VALID_BODY, WORKTREES } from "./quick-checks-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

describe("quick checks name the caller's rerun command in the static and knowledge-base repairs", () => {
  it("names the caller's rerun command in a failed static check", async () => {
    const { context } = contextWith(["tools/kore/src/cli/example.ts"], {
      "npm --prefix tools/kore run check": {
        code: 1,
        stdout: "",
        stderr: "lint failed",
      },
    });
    await expect(
      runQuickChecks(context, VALID_BODY, "harness pr quick-checks"),
    ).rejects.toThrow(
      "`npm --prefix tools/kore run check` failed, with this output: lint failed. Fix the step that the output names, commit and push the fix, then rerun `harness pr quick-checks`.",
    );
  });

  it("names the caller's rerun command and the --head branch in a failed knowledge base check", async () => {
    const { context } = contextWith(
      ["docs/guide.md"],
      {
        "git worktree list --porcelain": WORKTREES,
        "mise run kb-check -- --strict": {
          code: 1,
          stdout: "kb-check: 1 finding\ndocs/guide.md: broken link",
          stderr: "",
        },
      },
      [],
      { head: "other-branch" },
    );
    await expect(
      runQuickChecks(context, VALID_BODY, "harness pr quick-checks"),
    ).rejects.toThrow(
      "`mise run kb-check -- --strict` failed, with this output: kb-check: 1 finding\ndocs/guide.md: broken link. In /wt/other, the checkout of other-branch, fix the step that the output names, commit and push the fix, then rerun `harness pr quick-checks --head other-branch`.",
    );
  });
});
