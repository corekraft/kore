import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import type { PrComment } from "./checks.js";
import type { ChangeCommit } from "./change-authors.js";
import { localFlagOn } from "./self-change-flag.js";
import {
  authorMarker,
  challengeMarker,
  challengeOf,
  selfChangeCheck,
} from "./self-change.js";

vi.mock("./self-change-flag.js");

const HEAD = "a".repeat(40);

const HAIKU = { role: "writer", session: "w1", model: "claude-haiku-5-5" };
const SONNET = { role: "writer", session: "w2", model: "claude-sonnet-5-5" };
const SONNET_CHALLENGER = { ...SONNET, role: "challenger", session: "c1" };
const HAIKU_CHALLENGER = { ...HAIKU, role: "challenger", session: "c2" };

const writers = new Map<string, typeof HAIKU>();

function comment(
  writer: typeof HAIKU,
  verdict: "agree" | "disagree",
  createdAt = "2026-12-04T10:00:00Z",
): PrComment {
  const body = `${writer.session}-${verdict}-${writers.size}\n${challengeMarker(verdict, HEAD)}`;
  writers.set(body, writer);
  return { body, author: "owner", createdAt };
}

const TWO_WRITERS = `sender: writer w1 (pr evidence)\n${authorMarker(HAIKU)}\n${authorMarker(SONNET)}\nSummary.`;

const commitBy = (model: string, sha: string): ChangeCommit => ({
  sha: sha.repeat(40),
  parents: 1,
  message: `Fix\n\nCo-Authored-By: Claude ${model} <noreply@anthropic.com>`,
});
const HAIKU_COMMIT = commitBy("Haiku 5.5", "1");
const SONNET_COMMIT = commitBy("Sonnet 5.5", "2");
const BOTH = [HAIKU_COMMIT, SONNET_COMMIT];

function check(comments: PrComment[], commits: readonly ChangeCommit[] = BOTH) {
  return selfChangeCheck(
    { body: TWO_WRITERS, comments, headSha: HEAD },
    ["owner"],
    (text) => writers.get(text),
    commits,
  );
}

describe("a change that two models wrote needs an agreeing verdict for each model", () => {
  it("passes when a challenger on each model covers the other model's commits", () => {
    const agreed = [
      comment(SONNET_CHALLENGER, "agree"),
      comment(HAIKU_CHALLENGER, "agree", "2026-12-04T11:00:00Z"),
    ];
    expect(check(agreed)).toEqual({ result: "pass" });
  });

  it("waits for the other model's challenger when only one model has agreed", () => {
    expect(check([comment(SONNET_CHALLENGER, "agree")])).toMatchObject({
      result: "missing",
      detail: expect.stringContaining("claude-sonnet-5-5"),
    });
  });

  it("fails when any challenger disagrees with the head, also after a later agree", () => {
    const comments = [
      comment(HAIKU_CHALLENGER, "disagree"),
      comment(SONNET_CHALLENGER, "agree", "2026-12-04T11:00:00Z"),
      comment(HAIKU_CHALLENGER, "agree", "2026-12-04T12:00:00Z"),
    ];
    expect(check(comments).result).toBe("fail");
  });

  it("refuses a verdict from a session that wrote any part of the change", () => {
    const wrote = { ...SONNET_CHALLENGER, session: SONNET.session };
    expect(check([comment(wrote, "agree")]).result).toBe("fail");
  });
});

describe("a commit that names no known model fails the change closed", () => {
  it("fails a change whose commit list is empty, even when its author lines name the models", () => {
    expect(check([comment(SONNET_CHALLENGER, "agree")], [])).toMatchObject({
      result: "fail",
      detail: expect.stringContaining("no commits"),
    });
  });

  it("fails on a non-merge commit with no model trailer, naming its short sha", () => {
    const unnamed: ChangeCommit = {
      sha: "d".repeat(40),
      parents: 1,
      message: "Fix the probe",
    };
    expect(
      check([comment(SONNET_CHALLENGER, "agree")], [HAIKU_COMMIT, unnamed]),
    ).toMatchObject({
      result: "fail",
      detail: expect.stringContaining("dddddddd"),
    });
  });

  it("lets a merge commit with no model trailer through", () => {
    const merge: ChangeCommit = {
      sha: "e".repeat(40),
      parents: 2,
      message: "Merge branch 'main'",
    };
    expect(
      check(
        [
          comment(SONNET_CHALLENGER, "agree"),
          comment(HAIKU_CHALLENGER, "agree"),
        ],
        [HAIKU_COMMIT, SONNET_COMMIT, merge],
      ),
    ).toEqual({ result: "pass" });
  });
});

describe("the commits are read only for a change that is asked for the challenge", () => {
  it("reads no commit for a change that neither activates nor touches the judge", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    const readCommits = vi.fn(async () => BOTH);
    await challengeOf({
      fs: {} as FileSystem,
      root: "/repo",
      view: { body: TWO_WRITERS, comments: [], headSha: HEAD },
      reviewers: ["owner"],
      pattern: "feature-flagged",
      paths: ["tools/harness/src/cli/pr.ts"],
      readCommits,
    });
    expect(readCommits).not.toHaveBeenCalled();
  });
});
