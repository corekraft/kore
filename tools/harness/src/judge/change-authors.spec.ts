import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  changeWriters,
  readChangeCommits,
  trailerModels,
  type ChangeCommit,
} from "./change-authors.js";

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-5";
const HAIKU_TRAILER =
  "Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>";
const SONNET_TRAILER =
  "Co-authored-by: Claude Sonnet 5.5 <noreply@anthropic.com>";
const SHA = "1234567890abcdef1234567890abcdef12345678";

const commit = (message: string, parents = 1): ChangeCommit => ({
  sha: SHA,
  parents,
  message,
});
const authorOf = (model: string) => ({ session: "w1", model });

describe("a commit trailer names the model that wrote the commit", () => {
  it("reads the model from a Co-Authored-By trailer in the author-line form", () => {
    expect(trailerModels(`Fix the probe\n\n${HAIKU_TRAILER}\n`)).toEqual([
      HAIKU,
    ]);
  });

  it("reads the trailer whatever the letter case of its key", () => {
    expect(trailerModels(`Fix\n\n${SONNET_TRAILER}`)).toEqual([SONNET]);
  });

  it("reads no model from a trailer that names no Claude model", () => {
    expect(
      trailerModels(
        "Fix\n\nCo-Authored-By: Claude Code <noreply@anthropic.com>",
      ),
    ).toEqual([]);
  });
});

describe("the writers of a change are its author lines and its commit trailers", () => {
  it("counts one model when the author line and every trailer name it", () => {
    expect(
      changeWriters([authorOf(HAIKU)], [commit(`Fix\n\n${HAIKU_TRAILER}`)]),
    ).toEqual({ models: [HAIKU] });
  });

  it("counts a model that wrote a commit but has no author line", () => {
    expect(
      changeWriters(
        [authorOf(HAIKU)],
        [commit(`Fix\n\n${HAIKU_TRAILER}`), commit(`Fix\n\n${SONNET_TRAILER}`)],
      ),
    ).toEqual({ models: [HAIKU, SONNET] });
  });

  it("counts a model that has an author line but no trailer", () => {
    expect(
      changeWriters(
        [authorOf(HAIKU), authorOf(SONNET)],
        [commit(`Fix\n\n${HAIKU_TRAILER}`)],
      ),
    ).toEqual({ models: [HAIKU, SONNET] });
  });

  it("fails closed on a non-merge commit that names no known model, naming its short sha", () => {
    expect(changeWriters([authorOf(HAIKU)], [commit("Fix the probe")])).toEqual(
      { unknown: expect.stringContaining("12345678") },
    );
  });

  it("treats an empty commit list as unknown, so the author lines alone never pass", () => {
    expect(changeWriters([authorOf(HAIKU)], [])).toEqual({
      unknown: expect.stringContaining("no commits"),
    });
  });

  it("fails closed on a commit with a known model and a Claude trailer it cannot read, so no writer is dropped", () => {
    const mixed = commit(
      `Fix\n\n${HAIKU_TRAILER}\nCo-Authored-By: Claude Code <noreply@anthropic.com>`,
    );
    expect(changeWriters([authorOf(HAIKU)], [mixed])).toEqual({
      unknown: expect.stringContaining("12345678"),
    });
  });

  it("treats 250 commits as unknown, since the commits API returns at most 250", () => {
    const many = Array.from({ length: 250 }, () =>
      commit(`Fix\n\n${HAIKU_TRAILER}`),
    );
    expect(changeWriters([authorOf(HAIKU)], many)).toEqual({
      unknown: expect.stringContaining("250"),
    });
    expect(changeWriters([authorOf(HAIKU)], many.slice(1))).toEqual({
      models: [HAIKU],
    });
  });

  it("lets a merge commit that names no known model through", () => {
    expect(
      changeWriters(
        [authorOf(HAIKU)],
        [commit("Merge branch 'main'", 2), commit(`Fix\n\n${HAIKU_TRAILER}`)],
      ),
    ).toEqual({ models: [HAIKU] });
  });

  it("still counts a trailer that a merge commit names", () => {
    expect(
      changeWriters(
        [authorOf(HAIKU)],
        [commit(`Merge\n\n${SONNET_TRAILER}`, 2)],
      ),
    ).toEqual({ models: [HAIKU, SONNET] });
  });
});

describe("a pull request's commits are read with their parents and messages", () => {
  const line = (sha: string, parents: number, message: string) =>
    JSON.stringify({ sha, parents, message });

  it("returns one commit for each line of the API output", async () => {
    const run = vi.fn().mockResolvedValue({
      code: 0,
      stdout: `${line(SHA, 1, "Fix")}\n${line("b".repeat(40), 2, "Merge")}\n`,
      stderr: "",
    });
    const runner = { run } as unknown as Runner;
    expect(
      await readChangeCommits(runner, { root: "/wt", repo: "o/r", pr: 7 }),
    ).toEqual([
      { sha: SHA, parents: 1, message: "Fix" },
      { sha: "b".repeat(40), parents: 2, message: "Merge" },
    ]);
  });

  it("names the failed call and the fix when the commits cannot be read", async () => {
    const run = vi
      .fn()
      .mockResolvedValue({ code: 1, stdout: "", stderr: "HTTP 404" });
    const runner = { run } as unknown as Runner;
    await expect(
      readChangeCommits(runner, { root: "/wt", repo: "o/r", pr: 7 }),
    ).rejects.toThrow(
      "gh api failed for PR #7: HTTP 404. Check `gh auth status`",
    );
  });
});
