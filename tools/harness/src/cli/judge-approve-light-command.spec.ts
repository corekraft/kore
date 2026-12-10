import { describe, expect, it, vi } from "vitest";
import { approveCommands } from "./judge-approve-command.js";
import {
  contextOf,
  JUDGE_ENV,
  REPO,
  reportOf,
} from "./judge-command-support.js";
import {
  checkedPrecheck,
  failed,
  prNumber,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";

vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));

describe("harness judge approve refuses a light pull request from a judge on Haiku", () => {
  it("refuses it, names the Sonnet spawn that fixes it, and posts no approval", async () => {
    const env = { ...JUDGE_ENV, KORE_MODEL: "claude-haiku-5-5" };
    const { context, run } = contextOf("42", {}, false, { env });
    vi.mocked(failed).mockReturnValue(1);
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(repoOf).mockResolvedValue(REPO);
    vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ light: true }));

    expect(await approveCommands.approve?.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        message: expect.stringContaining(
          "this pane runs on claude-haiku-5-5 (KORE_MODEL). Spawn the judge on Sonnet with `harness session spawn --role judge --name <name> --model claude-sonnet-5-5",
        ),
      }),
    );
  });
});
