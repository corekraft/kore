import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import type { PrComment } from "./checks.js";
import { changeWriters } from "./change-authors.js";
import { localFlagOn } from "./self-change-flag.js";
import {
  authorMarker,
  challengeMarker,
  challengeOf,
  selfChangeCheck,
} from "./self-change.js";

vi.mock("./self-change-flag.js");
vi.mock("./change-authors.js");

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
const BOTH_MODELS = { models: [HAIKU.model, SONNET.model] };

function check(
  comments: PrComment[],
  counted: ReturnType<typeof changeWriters> = BOTH_MODELS,
) {
  vi.mocked(changeWriters).mockReturnValue(counted);
  return selfChangeCheck(
    { body: TWO_WRITERS, comments, headSha: HEAD },
    ["owner"],
    (text) => writers.get(text),
    [],
  );
}

beforeEach(() => {
  writers.clear();
  vi.clearAllMocks();
});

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

describe("a verdict from the model that wrote the whole change is refused", () => {
  it("names the model the challenger must differ from", () => {
    const same = { ...SONNET_CHALLENGER, model: HAIKU.model };
    expect(
      check([comment(same, "agree")], { models: [HAIKU.model] }).detail,
    ).toContain(`a model other than ${HAIKU.model}`);
  });
});

describe("a change whose writers cannot be counted fails closed", () => {
  it("fails with the reason the writers could not be counted", () => {
    const reason =
      "the pull request has no commits to read, so its writers cannot be counted; push a commit, then rerun.";
    expect(
      check([comment(SONNET_CHALLENGER, "agree")], { unknown: reason }),
    ).toEqual({
      result: "fail",
      detail: `${reason} Then have a challenger judge the new head.`,
    });
  });

  it("lets a verdict pass only when the writers were counted", () => {
    expect(
      check([comment(SONNET_CHALLENGER, "agree")], BOTH_MODELS).result,
    ).toBe("missing");
  });
});

describe("the commits are read only for a change that is asked for the challenge", () => {
  it("reads no commit for a change that neither activates nor touches the judge", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    const readCommits = vi.fn(async () => []);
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
