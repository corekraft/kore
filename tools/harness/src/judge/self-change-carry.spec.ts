import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner } from "../runtime/index.js";
import type { PrComment } from "./checks.js";
import { changeWriters, type ChangeCommit } from "./change-authors.js";
import { carriedHeads } from "./checks-review.js";
import { localFlagOn } from "./self-change-flag.js";
import {
  authorMarker,
  challengedHeads,
  challengeMarker,
  challengeOf,
  selfChangeCheck,
  type ChallengeRead,
} from "./self-change.js";

vi.mock("./self-change-flag.js");
vi.mock("./change-authors.js");
vi.mock("./checks-review.js", () => ({ carriedHeads: vi.fn() }));

const HEAD = "a".repeat(40);
const CARRIED = "c".repeat(40);

const AUTHOR = { role: "writer", session: "w1", model: "claude-haiku-5-5" };
const OTHER = {
  role: "challenger",
  session: "c1",
  model: "claude-sonnet-5-5",
};

const writers = new Map<string, typeof AUTHOR>();

function comment(
  writer: typeof AUTHOR,
  verdict: "agree" | "disagree",
  more: { head?: string; createdAt?: string } = {},
): PrComment {
  const body = `${writer.session}-${verdict}-${writers.size}\n${challengeMarker(verdict, more.head ?? HEAD)}`;
  writers.set(body, writer);
  return {
    body,
    author: "owner",
    createdAt: more.createdAt ?? "2026-12-04T10:00:00Z",
  };
}

const BODY = `sender: writer w1 (pr evidence)\n${authorMarker(AUTHOR)}\nSummary.`;

const HAIKU_COMMIT: ChangeCommit = {
  sha: "1".repeat(40),
  parents: 1,
  message: "Fix\n\nCo-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>",
};

beforeEach(() => {
  writers.clear();
  vi.clearAllMocks();
  vi.mocked(changeWriters).mockReturnValue({ models: [AUTHOR.model] });
});

describe("a challenger verdict on a carried head counts, and a later one on any carried head blocks", () => {
  const checkOn = (comments: PrComment[], heads: readonly string[]) =>
    selfChangeCheck(
      { body: BODY, comments, headSha: HEAD },
      ["owner"],
      (text) => writers.get(text),
      [HAIKU_COMMIT],
      heads,
    );

  it("passes an agreement on a carried head when no disagreement is on a carried head", () => {
    const agreed = comment(OTHER, "agree", {
      head: CARRIED,
      createdAt: "2026-12-04T09:00:00Z",
    });
    expect(checkOn([agreed], [HEAD, CARRIED])).toEqual({ result: "pass" });
  });

  it("blocks on a disagreement on a carried head that came after the agreement on the head", () => {
    const comments = [
      comment(OTHER, "agree"),
      comment(OTHER, "disagree", {
        head: CARRIED,
        createdAt: "2026-12-04T11:00:00Z",
      }),
    ];
    expect(checkOn(comments, [HEAD, CARRIED]).result).toBe("fail");
  });

  it("keeps blocking on an older disagreement on a carried head, as it does on the head", () => {
    const comments = [
      comment(OTHER, "disagree", {
        head: CARRIED,
        createdAt: "2026-12-04T09:00:00Z",
      }),
      comment(OTHER, "agree"),
    ];
    expect(checkOn(comments, [HEAD, CARRIED]).result).toBe("fail");
  });

  it("waits on an agreement on a head that the carry does not list", () => {
    const agreed = comment(OTHER, "agree", { head: CARRIED });
    expect(checkOn([agreed], [HEAD]).result).toBe("missing");
  });
});

describe("the loop-challenge check carries a challenger verdict only when a carry is given", () => {
  const FS = {} as FileSystem;
  const RUNNER = {} as Runner;
  const CARRY = {
    runner: RUNNER,
    repo: "corekraft/kore",
    base: "main",
    carryOn: true,
  };
  const read = (over: Partial<ChallengeRead> = {}): ChallengeRead => ({
    fs: FS,
    root: "/repo",
    view: {
      body: BODY,
      comments: [comment(OTHER, "agree", { head: CARRIED })],
      headSha: HEAD,
    },
    reviewers: ["owner"],
    pattern: "activation",
    paths: [],
    readWriter: (text) => writers.get(text),
    readCommits: async () => [HAIKU_COMMIT],
    ...over,
  });

  it("passes an agreement that names an earlier head once the carry lists that head", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(carriedHeads).mockResolvedValue([HEAD, CARRIED]);
    expect(await challengeOf(read({ carry: CARRY }))).toEqual({
      lightChallenge: { result: "pass" },
    });
    expect(carriedHeads).toHaveBeenCalledWith(
      { runner: RUNNER, root: "/repo", repo: "corekraft/kore" },
      HEAD,
      [CARRIED],
      CARRY,
    );
  });

  it("waits on that agreement when the carry does not list its head", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(carriedHeads).mockResolvedValue([HEAD]);
    expect(await challengeOf(read({ carry: CARRY }))).toEqual({
      lightChallenge: {
        result: "missing",
        detail: expect.stringContaining("no challenger verdict"),
      },
    });
  });

  it("reads the head alone, and asks git for nothing, when no carry is given", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await challengeOf(read())).toEqual({
      lightChallenge: {
        result: "missing",
        detail: expect.stringContaining("no challenger verdict"),
      },
    });
    expect(carriedHeads).not.toHaveBeenCalled();
  });
});

describe("challengedHeads names the heads the challenger check reads", () => {
  const RUNNER = {} as Runner;
  const CARRY = {
    runner: RUNNER,
    repo: "corekraft/kore",
    base: "main",
    carryOn: true,
  };
  const view = {
    body: BODY,
    comments: [comment(OTHER, "agree", { head: CARRIED })],
    headSha: HEAD,
  };
  it("names the head and the earlier heads its carry gives", async () => {
    vi.mocked(carriedHeads).mockResolvedValue([HEAD, CARRIED]);
    expect(await challengedHeads("/repo", view, ["owner"], CARRY)).toEqual([
      HEAD,
      CARRIED,
    ]);
    expect(carriedHeads).toHaveBeenCalledWith(
      { runner: RUNNER, root: "/repo", repo: "corekraft/kore" },
      HEAD,
      [CARRIED],
      CARRY,
    );
  });
});
