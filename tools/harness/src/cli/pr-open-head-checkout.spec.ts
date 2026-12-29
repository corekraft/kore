import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";
import { quickChecksOf } from "./pr-open-quick-checks.js";

vi.mock("./pr-open-review.js", () => ({
  localFlagOn:
    vi.fn<(context: CommandContext, flag: string) => Promise<boolean>>(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

const WORKTREES =
  "worktree /repo\nHEAD 1111\nbranch refs/heads/main\n\nworktree /wt/other\nHEAD 2222\nbranch refs/heads/other-branch\n";
const SPEC = "tools/harness/src/cli/example.spec.ts";
const VALID_BODY = "Summary.\n\nSafety pattern: no-behaviour-change\n";

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
  vi.mocked(localFlagOn).mockResolvedValue(true);
});

describe("pr open checks a named --head in the checkout that holds its branch", () => {
  it("runs the related tests of a changed spec in the checkout that holds the named --head branch", async () => {
    const run = vi.fn(async (command: string, args: string[]) => {
      const key = [command, ...args].join(" ");
      if (key === "git worktree list --porcelain") {
        return { code: 0, stdout: WORKTREES, stderr: "" };
      }
      if (key.startsWith("git diff --name-only")) {
        return { code: 0, stdout: SPEC, stderr: "" };
      }
      return { code: 0, stdout: "", stderr: "" };
    });
    const context = {
      options: { head: "other-branch" },
      deps: {
        runner: { run },
        root: () => Promise.resolve("/repo"),
        fs: { readFile: vi.fn(), exists: vi.fn() },
        cwd: "/repo",
        stdout: vi.fn(),
        stderr: vi.fn(),
        env: {},
      },
    } as unknown as CommandContext;

    await expect(quickChecksOf(context, VALID_BODY)).resolves.toBeUndefined();
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "test-related", SPEC],
      { cwd: "/wt/other" },
    ]);
  });
});
