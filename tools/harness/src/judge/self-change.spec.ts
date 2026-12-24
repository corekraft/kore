import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import type { PrComment } from "./checks.js";
import { localFlagOn } from "./self-change-flag.js";
import {
  authorMarker,
  challengeMarker,
  challengeOf,
  challengeRequired,
  readAuthors,
  selfChangeCheck,
  type ChallengeRead,
} from "./self-change.js";
import { changeWriters, type ChangeCommit } from "./change-authors.js";

vi.mock("./self-change-flag.js");
vi.mock("./change-authors.js");
vi.mock("./trusted-comments.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./trusted-comments.js")>()),
  trustOf: vi.fn(),
}));
vi.mock("./checks-review.js", () => ({ carriedHeads: vi.fn() }));

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);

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
  more: {
    head?: string;
    author?: string;
    type?: string;
    appSlug?: string;
    createdAt?: string;
  } = {},
): PrComment {
  const body = `${writer.session}-${verdict}-${writers.size}\n${challengeMarker(verdict, more.head ?? HEAD)}`;
  writers.set(body, writer);
  return {
    body,
    author: more.author ?? "owner",
    type: more.type,
    appSlug: more.appSlug,
    createdAt: more.createdAt ?? "2026-12-04T10:00:00Z",
  };
}

const BODY = `sender: writer w1 (pr evidence)\n${authorMarker(AUTHOR)}\nSummary.`;

const HAIKU_COMMIT: ChangeCommit = {
  sha: "1".repeat(40),
  parents: 1,
  message: "Fix\n\nCo-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>",
};

function check(
  comments: PrComment[],
  body = BODY,
  commits: readonly ChangeCommit[] = [HAIKU_COMMIT],
) {
  return selfChangeCheck(
    { body, comments, headSha: HEAD },
    ["owner"],
    (text) => writers.get(text),
    commits,
    { trust: undefined },
  );
}

beforeEach(() => {
  writers.clear();
  vi.clearAllMocks();
  vi.mocked(changeWriters).mockReturnValue({ models: [AUTHOR.model] });
});

describe("a self-change needs a challenger verdict from another model", () => {
  it("passes when a challenger on another model agrees with the current head", () => {
    expect(check([comment(OTHER, "agree")])).toEqual({ result: "pass" });
  });

  it("waits when no challenger has given a verdict", () => {
    expect(check([]).result).toBe("missing");
  });

  it("says the verdict command posts only while light-path or loop-self-change is on", () => {
    expect(check([]).detail).toContain(
      "which posts only while the light-path or the loop-self-change flag is on",
    );
  });

  it("waits when the only verdict names an earlier head", () => {
    expect(check([comment(OTHER, "agree", { head: OLD })]).result).toBe(
      "missing",
    );
  });

  it("ignores a verdict from a login the judge does not trust", () => {
    expect(check([comment(OTHER, "agree", { author: "x" })]).result).toBe(
      "missing",
    );
  });

  it("ignores a verdict from a session that is not a challenger", () => {
    const writer = { ...OTHER, role: "writer" };
    expect(check([comment(writer, "agree")]).result).toBe("missing");
  });

  it("refuses a verdict from the author's model", () => {
    const same = { ...OTHER, model: AUTHOR.model };
    expect(check([comment(same, "agree")])).toMatchObject({
      result: "fail",
      detail: expect.stringContaining(AUTHOR.model),
    });
  });

  it("refuses a verdict from the author's own session", () => {
    const own = { ...OTHER, session: AUTHOR.session };
    expect(check([comment(own, "agree")]).result).toBe("fail");
  });

  it("refuses when the newest verdict disagrees", () => {
    const comments = [
      comment(OTHER, "disagree", { createdAt: "2026-12-04T11:00:00Z" }),
      comment(OTHER, "agree", { createdAt: "2026-12-04T10:00:00Z" }),
    ];
    expect(check(comments).result).toBe("fail");
  });

  it("says how to answer a disagreement", () => {
    expect(check([comment(OTHER, "disagree")]).detail).toContain(
      "read its reason on the PR, push a new head that answers it, then have a challenger run `harness judge challenge <pr>` again",
    );
  });

  it("refuses a PR whose body names no author model", () => {
    expect(check([comment(OTHER, "agree")], "unmarked")).toMatchObject({
      result: "fail",
      detail: expect.stringContaining("harness pr open"),
    });
  });

  it("names the light-path flag first, and asks for an idea flag only with light-path off", () => {
    const detail = check([comment(OTHER, "agree")], "unmarked").detail ?? "";
    expect(detail).toContain("while the light-path flag is on");
    expect(detail).toContain(
      "with light-path off, open it with `harness pr open --idea <n>`",
    );
    expect(detail.indexOf("while the light-path flag is on")).toBeLessThan(
      detail.indexOf("--idea"),
    );
  });
});

describe("the loop-challenge check is asked only while light-path is on", () => {
  const FS = {} as FileSystem;
  const JUDGE_FILE = "tools/harness/src/judge/precheck.ts";
  const read = (over: Partial<ChallengeRead> = {}): ChallengeRead => ({
    fs: FS,
    root: "/repo",
    view: { body: BODY, comments: [], headSha: HEAD },
    reviewers: ["owner"],
    pattern: "activation",
    paths: [],
    readWriter: (text) => writers.get(text),
    readCommits: async () => [HAIKU_COMMIT],
    ...over,
  });
  const flagsOn = (on: readonly string[]) =>
    vi
      .mocked(localFlagOn)
      .mockImplementation(async (_fs, _root, flag) => on.includes(flag));

  it("asks for no challenge while light-path is off, even with loop-self-change on, so the checks are unchanged", async () => {
    flagsOn(["loop-self-change"]);
    expect(await challengeOf(read())).toEqual({});
  });

  it("asks for no challenge, and reads no flag, for a change that neither activates nor touches the judge", async () => {
    flagsOn(["light-path"]);
    const cli = read({
      pattern: "feature-flagged",
      paths: ["tools/harness/src/cli/pr.ts"],
    });
    expect(await challengeOf(cli)).toEqual({});
    expect(localFlagOn).not.toHaveBeenCalled();
  });

  it("asks for a challenge for an activation or a change under the judge, which is missing with no verdict", async () => {
    flagsOn(["light-path"]);
    const missing = {
      lightChallenge: {
        result: "missing",
        detail: expect.stringContaining("no challenger verdict"),
      },
    };
    expect(await challengeOf(read())).toEqual(missing);
    expect(
      await challengeOf(
        read({ pattern: "feature-flagged", paths: [JUDGE_FILE] }),
      ),
    ).toEqual(missing);
  });

  it("passes an activation whose challenger on another model agrees with its head", async () => {
    flagsOn(["light-path"]);
    const agreed = read({
      view: {
        body: BODY,
        comments: [comment(OTHER, "agree")],
        headSha: HEAD,
      },
    });
    expect(await challengeOf(agreed)).toEqual({
      lightChallenge: { result: "pass" },
    });
  });

  it("lets a flag that cannot be read through, so no verdict is faked", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(
      new Error("The light-path flag cannot be read"),
    );
    await expect(challengeOf(read())).rejects.toThrow("light-path");
  });
});

describe("an activation or a change to the judge asks for a challenger verdict", () => {
  it("asks for one for an activation, or for a change under the judge, whatever the other", () => {
    expect(challengeRequired("activation", ["docs/a.md"])).toBe(true);
    expect(
      challengeRequired("no-behaviour-change", [
        "tools/harness/src/judge/precheck.ts",
      ]),
    ).toBe(true);
  });

  it("asks for none for a change elsewhere, or for a directory only named like the judge", () => {
    expect(
      challengeRequired("feature-flagged", ["tools/harness/src/cli/pr.ts"]),
    ).toBe(false);
    expect(
      challengeRequired("feature-flagged", ["tools/harness/src/judges/a.ts"]),
    ).toBe(false);
  });
});

describe("a self-change counts an app/<slug> reviewer only through its bot account", () => {
  const APP = ["app/kore-reviewer"];
  const botVerdict = (verdict: "agree" | "disagree") =>
    comment(OTHER, verdict, {
      author: "kore-reviewer[bot]",
      type: "Bot",
      appSlug: "kore-reviewer",
    });
  const checkAs = (comments: PrComment[]) =>
    selfChangeCheck(
      { body: BODY, comments, headSha: HEAD },
      APP,
      (text) => writers.get(text),
      [HAIKU_COMMIT],
      { trust: undefined },
    );

  it("passes when the App's bot account agrees with the current head", () => {
    expect(checkAs([botVerdict("agree")])).toEqual({ result: "pass" });
  });

  it("ignores a same-name User account's newer disagreement", () => {
    const user = comment(OTHER, "disagree", {
      author: "kore-reviewer",
      type: "User",
      createdAt: "2026-12-04T11:00:00Z",
    });
    expect(checkAs([user, botVerdict("agree")])).toEqual({ result: "pass" });
  });
});

describe("a Sonnet 5.6 challenger is the same family as a Sonnet 5.5 author", () => {
  it("refuses a Sonnet 5.6 verdict on a change that Sonnet 5.5 wrote", () => {
    const sonnetAuthor = { ...AUTHOR, model: "claude-sonnet-5-5" };
    vi.mocked(changeWriters).mockReturnValue({ models: [sonnetAuthor.model] });
    const body = `sender: writer w1 (pr evidence)\n${authorMarker(sonnetAuthor)}\nSummary.`;
    const sonnetChallenger = { ...OTHER, model: "claude-sonnet-5-6" };
    expect(check([comment(sonnetChallenger, "agree")], body)).toMatchObject({
      result: "fail",
      detail: expect.stringContaining("another model family"),
    });
  });
});

describe("the author marker names who wrote the change", () => {
  it("reads it whatever command signed the body last", () => {
    const other = `sender: orchestrator o1 (pr evidence)\n${authorMarker(AUTHOR)}\n`;
    expect(readAuthors(other)).toEqual([
      { session: "w1", model: "claude-haiku-5-5" },
    ]);
  });

  it("reads every author line in a body that names two writers", () => {
    const two = `${authorMarker(AUTHOR)}\n${authorMarker(OTHER)}\n`;
    expect(readAuthors(two)).toEqual([
      { session: "w1", model: "claude-haiku-5-5" },
      { session: "c1", model: "claude-sonnet-5-5" },
    ]);
  });
});
