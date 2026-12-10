import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { ghFollowUpsReader } from "./retro-audit-upstream.js";
import { MERGED, iso } from "./retro-audit-upstream-support.js";

const LIST = JSON.stringify([
  { title: "fix(harness): undo", body: "Fixes #42", mergedAt: iso(MERGED) },
]);

function runnerReplying(reply: {
  code: number;
  stdout: string;
  stderr: string;
}) {
  const run = vi.fn().mockResolvedValue(reply);
  return { run: run as Runner["run"], calls: run };
}

describe("ghFollowUpsReader asks gh for the merged pull requests that name a PR", () => {
  it("asks for merged pull requests that name the PR, with title, body and merge time, in the repository root", async () => {
    const runner = runnerReplying({ code: 0, stdout: LIST, stderr: "" });

    await ghFollowUpsReader(
      { run: runner.run } as Runner,
      "/repo",
      vi.fn(),
    )(42);

    expect(runner.calls).toHaveBeenCalledWith(
      "gh",
      [
        "pr",
        "list",
        "--state",
        "merged",
        "--search",
        "#42",
        "--limit",
        "100",
        "--json",
        "title,body,mergedAt",
      ],
      { cwd: "/repo" },
    );
  });

  it("returns the pull requests gh listed", async () => {
    const runner = runnerReplying({ code: 0, stdout: LIST, stderr: "" });

    const found = await ghFollowUpsReader(
      { run: runner.run } as Runner,
      "/repo",
      vi.fn(),
    )(42);

    expect(found).toEqual([
      { title: "fix(harness): undo", body: "Fixes #42", mergedAt: iso(MERGED) },
    ]);
  });

  it("returns undefined and says why when gh fails, so the sample stays unreadable", async () => {
    const runner = runnerReplying({ code: 1, stdout: "", stderr: "no auth" });
    const note = vi.fn();

    const found = await ghFollowUpsReader(
      { run: runner.run } as Runner,
      "/repo",
      note,
    )(42);

    expect(found).toBeUndefined();
    expect(note).toHaveBeenCalledWith(expect.stringContaining("no auth"));
    expect(note).toHaveBeenCalledWith(
      expect.stringContaining("gh auth status"),
    );
  });

  it("returns undefined when gh prints something that is not a list", async () => {
    const runner = runnerReplying({ code: 0, stdout: "{}", stderr: "" });

    const found = await ghFollowUpsReader(
      { run: runner.run } as Runner,
      "/repo",
      vi.fn(),
    )(42);

    expect(found).toBeUndefined();
  });
});
