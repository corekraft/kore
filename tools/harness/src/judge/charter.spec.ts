import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSender } from "../sender/index.js";
import { charterReview } from "./charter.js";
import { view } from "./checks-support.js";
import type { PrComment } from "./checks.js";
import type { ChangedFile } from "./diff.js";
import { JudgeError } from "./errors.js";
import type { Api } from "./manifest-source.js";

vi.mock("../sender/index.js", () => ({ readSender: vi.fn() }));

const HEAD = "abc1234def";
const MATCHER = "tools/harness/src/decision/reserved.ts";

const api = vi.fn<Api>();
const gh = vi.fn<(args: string[]) => Promise<string>>();

const file = (path: string, more: Partial<ChangedFile> = {}): ChangedFile => ({
  path,
  previousPath: path,
  deleted: false,
  added: [],
  addedLines: [],
  removed: 0,
  netRemoved: 0,
  after: [],
  trail: [],
  ...more,
});

const comment = (body: string, author = "owner"): PrComment => ({
  body,
  author,
  createdAt: "2026-12-04T00:00:00Z",
});

const review = (files: ChangedFile[], comments: PrComment[] = []) =>
  charterReview({
    api,
    gh,
    repo: "o/r",
    owner: "owner",
    pr: 42,
    files,
    view: view({ baseSha: "base", headSha: HEAD, comments }),
  });

const reviews = (
  ...entries: {
    login: string;
    state: string;
    commit: string;
    body?: string;
    at?: string;
  }[]
) =>
  gh.mockResolvedValue(
    JSON.stringify({
      reviews: entries.map((e) => ({
        author: { login: e.login },
        state: e.state,
        body: e.body ?? "",
        submittedAt: e.at ?? "2026-12-04T01:00:00Z",
        commit: { oid: e.commit },
      })),
    }),
  );

const agents = (safety: string, other: string) =>
  `# AGENTS\n\n## Safety\n\n${safety}\n\n## Code\n\n${other}\n`;

const sides = (before: string, after: string) =>
  api.mockImplementation((args) => {
    if (args.includes("--jq")) {
      return Promise.resolve("mergebase\n");
    }
    return Promise.resolve(args.at(-1)?.endsWith(HEAD) ? after : before);
  });

beforeEach(() => {
  vi.resetAllMocks();
  reviews();
  vi.mocked(readSender).mockImplementation((body) =>
    body.startsWith("sender:") ? { command: "pr" } : undefined,
  );
});

describe("a pull request that touches no charter file", () => {
  it("passes with no owner step, and reads nothing from GitHub", async () => {
    expect(await review([file("tools/harness/src/queue/queue.ts")])).toEqual({
      result: "pass",
    });
    expect(api).not.toHaveBeenCalled();
    expect(gh).not.toHaveBeenCalled();
  });

  it("includes an AGENTS.md edit outside the Safety section", async () => {
    sides(agents("same", "old"), agents("same", "new"));

    expect(await review([file("AGENTS.md")])).toEqual({ result: "pass" });
  });
});

describe("a pull request that touches a charter file without the owner", () => {
  it.each([
    "docs/decisions/0215-the-delivery-loop.md",
    "docs/domains/factory/decisions/0215-the-delivery-loop.md",
    MATCHER,
    "tools/harness/src/goal/goal-metrics.ts",
    "tools/harness/src/cli/flow-scorecard-reads.ts",
    "tools/harness/src/judge/charter.ts",
  ])("is refused, naming %s", async (path) => {
    const check = await review([file(path)]);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain(path);
    expect(check.detail).toContain("approve charter");
  });

  it("is refused for a charter file renamed away", async () => {
    const check = await review([
      file("tools/harness/src/decision/other.ts", { previousPath: MATCHER }),
    ]);

    expect(check.detail).toContain(MATCHER);
  });

  it("is refused when the Safety section of AGENTS.md changes", async () => {
    sides(agents("old", "same"), agents("new", "same"));

    const check = await review([file("AGENTS.md")]);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain("AGENTS.md (Safety)");
    expect(api).toHaveBeenCalledWith(
      expect.arrayContaining(["repos/o/r/contents/AGENTS.md?ref=mergebase"]),
    );
  });

  it("is refused when AGENTS.md is deleted, without reading the head", async () => {
    const check = await review([file("AGENTS.md", { deleted: true })]);

    expect(check.result).toBe("fail");
    expect(api).not.toHaveBeenCalled();
  });

  it("lets a failed read through, so an unreadable AGENTS.md never passes", async () => {
    api.mockRejectedValue(new JudgeError("gh failed"));

    await expect(review([file("AGENTS.md")])).rejects.toThrow("gh failed");
  });
});

describe("the owner's review", () => {
  it.each([
    "approve charter\nhead abc1234",
    "Read head abc1234def.\nApprove charter\n",
  ])(
    "is an untagged owner comment on the head with the line: %j",
    async (body) => {
      expect(await review([file(MATCHER)], [comment(body)])).toEqual({
        result: "pass",
      });
    },
  );

  it.each([
    [
      "a tagged comment",
      comment("sender: writer w (pr)\napprove charter\nhead abc1234"),
    ],
    [
      "an hc message",
      comment('<hc from="t1 w">\napprove charter\nhead abc1234'),
    ],
    ["another login", comment("approve charter\nhead abc1234", "kore-judge")],
    ["a refusal", comment("I do not approve charter changes, head abc1234")],
  ])("is not %s", async (_name, said) => {
    expect((await review([file(MATCHER)], [said])).result).toBe("fail");
  });

  it.each(["approve charter", "approve charter\nhead 9999999"])(
    "is not a comment that does not name this head: %j",
    async (body) => {
      const check = await review([file(MATCHER)], [comment(body)]);

      expect(check.result).toBe("fail");
    },
  );
});

describe("the owner's review through GitHub", () => {
  it("is an APPROVED review by the owner on the head", async () => {
    reviews({ login: "owner", state: "APPROVED", commit: HEAD });

    expect(await review([file(MATCHER)])).toEqual({ result: "pass" });
    expect(gh).toHaveBeenCalledWith(["pr", "view", "42", "--json", "reviews"]);
  });

  it.each([
    ["the judge's approval", "kore-judge", "APPROVED", HEAD],
    ["an approval of an older head", "owner", "APPROVED", "old"],
    ["a comment review", "owner", "COMMENTED", HEAD],
  ])("is not %s", async (_name, login, state, commit) => {
    reviews({ login, state, commit });

    expect((await review([file(MATCHER)])).result).toBe("fail");
  });

  it.each(["sender: judge j (judge approve)", "[orchestrator] ok"])(
    "is not an approval an agent wrote under the owner's login: %j",
    async (body) => {
      reviews({ login: "owner", state: "APPROVED", commit: HEAD, body });

      expect((await review([file(MATCHER)])).result).toBe("fail");
    },
  );

  it("is withdrawn by a later request for changes", async () => {
    reviews(
      { login: "owner", state: "APPROVED", commit: HEAD },
      { login: "owner", state: "CHANGES_REQUESTED", commit: HEAD },
    );

    expect((await review([file(MATCHER)])).result).toBe("fail");
  });

  it.each([
    ["2026-12-04T01:00:00Z", "fail"],
    ["2026-12-03T23:00:00Z", "pass"],
  ])(
    "weighs a comment approval against a request for changes made at %s: %s",
    async (at, result) => {
      reviews({
        login: "owner",
        state: "CHANGES_REQUESTED",
        commit: HEAD,
        at,
      });

      const check = await review(
        [file(MATCHER)],
        [comment("approve charter\nhead abc1234")],
      );

      expect(check.result).toBe(result);
    },
  );

  it.each([
    "nope",
    "null",
    "{}",
    '{"reviews":[null]}',
    '{"reviews":["APPROVED"]}',
    '{"reviews":[{"state":1}]}',
    '{"reviews":[{"author":"owner"}]}',
    '{"reviews":[{"commit":{"oid":7}}]}',
  ])(
    "is refused with a cause when GitHub's reviews cannot be read: %s",
    async (stdout) => {
      gh.mockResolvedValue(stdout);

      await expect(review([file(MATCHER)])).rejects.toThrow(JudgeError);
    },
  );

  it("reads a review whose author and commit GitHub leaves null", async () => {
    gh.mockResolvedValue(
      '{"reviews":[{"author":null,"state":"APPROVED","body":null,"submittedAt":null,"commit":null}]}',
    );

    expect((await review([file(MATCHER)])).result).toBe("fail");
  });
});
