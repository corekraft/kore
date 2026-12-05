import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { ghPrReader } from "./retro-audit-window.js";

const MERGED_JSON = JSON.stringify({
  state: "MERGED",
  mergedAt: "2026-01-03T00:00:00.000Z",
  headRefOid: "abc1234",
});

function runnerReplying(reply: {
  code: number;
  stdout: string;
  stderr: string;
}) {
  const run = vi.fn().mockResolvedValue(reply);
  return { run: run as Runner["run"], calls: run };
}

describe("ghPrReader reads a pull request's merge state through gh", () => {
  it("returns the state, merge time and head the gh view printed", async () => {
    const runner = runnerReplying({ code: 0, stdout: MERGED_JSON, stderr: "" });
    const note = vi.fn();

    const state = await ghPrReader(
      { run: runner.run } as Runner,
      "/repo",
      note,
    )(42);

    expect(state).toEqual({
      state: "MERGED",
      mergedAt: "2026-01-03T00:00:00.000Z",
      headRefOid: "abc1234",
    });
    expect(note).not.toHaveBeenCalled();
  });

  it("asks gh for the view of that PR in the repository root", async () => {
    const runner = runnerReplying({ code: 0, stdout: MERGED_JSON, stderr: "" });

    await ghPrReader({ run: runner.run } as Runner, "/repo", vi.fn())(42);

    expect(runner.calls).toHaveBeenCalledWith(
      "gh",
      ["pr", "view", "42", "--json", "state,mergedAt,headRefOid"],
      { cwd: "/repo" },
    );
  });

  it("names the PR and the gh error, and returns no state, when the read fails", async () => {
    const runner = runnerReplying({ code: 1, stdout: "", stderr: "HTTP 401" });
    const note = vi.fn();

    const state = await ghPrReader(
      { run: runner.run } as Runner,
      "/repo",
      note,
    )(42);

    expect(state).toBeUndefined();
    expect(note).toHaveBeenCalledWith(expect.stringContaining("gh pr view 42"));
    expect(note).toHaveBeenCalledWith(expect.stringContaining("HTTP 401"));
  });

  it("returns no state, and says the output was unreadable, when gh printed no JSON", async () => {
    const runner = runnerReplying({ code: 0, stdout: "not json", stderr: "" });
    const note = vi.fn();

    const state = await ghPrReader(
      { run: runner.run } as Runner,
      "/repo",
      note,
    )(42);

    expect(state).toBeUndefined();
    expect(note).toHaveBeenCalledWith(
      expect.stringContaining("unreadable output"),
    );
  });
});
