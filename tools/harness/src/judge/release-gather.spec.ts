import { beforeEach, describe, expect, it, vi } from "vitest";
import { fileAt } from "./hostname-claims-tree.js";
import { gatherReleaseFacts } from "./release-gather.js";
import { manifestVersion } from "./release-proof.js";

vi.mock("./hostname-claims-tree.js");
vi.mock("./release-proof.js");

const REPO = "corekraft/kore";
const R = `repos/${REPO}`;
const MANIFEST = ".release-please-manifest.json";

const PULL = {
  title: "chore(main): release 0.52.0",
  body: "notes",
  state: "open",
  merged: false,
  mergeCommit: "test-merge",
  base: "main",
  headRef: "release-please--branches--main",
  headRepo: REPO,
  headSha: "head",
  author: { login: "github-actions[bot]", type: "Bot" },
};

const COMMIT = {
  sha: "head",
  parents: ["parent"],
  author: "github-actions[bot]",
  committer: "web-flow",
  message: "chore(main): release 0.52.0",
  verified: true,
  committedAt: "2026-12-07T22:22:31Z",
  files: [
    { path: MANIFEST, status: "modified" },
    { path: "CHANGELOG.md", status: "modified" },
  ],
};

const BRANCH = "refs/heads/release-please--branches--main";
const LOG = `${R}/activity?ref=${BRANCH}&direction=desc&per_page=100`;

const movesOf = (...entries: [after: string, actor: string | null][]) =>
  entries
    .map(([after, actor]) => `${JSON.stringify({ after, actor })}\n`)
    .join("");

const FEAT = { sha: "p", message: "feat: x" };
const CHORE = { sha: "c", message: "chore: y" };

function answers(change: Record<string, unknown> = {}) {
  return {
    [`${R}/pulls/42`]: PULL,
    [`${R}/git/ref/heads/main`]: "main1\n",
    [`${R}/commits/head`]: COMMIT,
    [LOG]: movesOf(["head", "github-actions[bot]"]),
    [`${R}/compare/main1...head?per_page=2`]: {
      total: 1,
      commits: ["head"],
    },
    [`${R}/compare/parent...main1?per_page=1`]: "ahead\n",
    [`${R}/git/trees/head`]: [
      { path: MANIFEST, mode: "100644" },
      { path: "CHANGELOG.md", mode: "100755" },
    ],
    [`${R}/commits?sha=main1&path=${MANIFEST}&per_page=30`]: [
      { sha: "reformat", parent: "bump" },
      { sha: "bump", parent: "before" },
    ],
    [`${R}/git/matching-refs/tags/v0.51.0`]: [
      { ref: "refs/tags/v0.51.01", sha: "other", type: "commit" },
      { ref: "refs/tags/v0.51.0", sha: "bump", type: "commit" },
    ],
    [`${R}/compare/bump...main1?per_page=100&page=1`]: {
      total: 2,
      commits: [FEAT],
    },
    [`${R}/compare/bump...main1?per_page=100&page=2`]: {
      total: 2,
      commits: [CHORE],
    },
    ...change,
  };
}

class Pages {
  constructor(readonly pages: readonly string[]) {}
}

function apiOf(table: Record<string, unknown>) {
  return vi.fn((args: readonly string[]) => {
    const answer = table[args.find((arg) => arg.startsWith("repos/")) ?? ""];
    const found =
      answer instanceof Pages
        ? answer.pages
            .slice(0, args.includes("--paginate") ? undefined : 1)
            .join("")
        : answer;
    if (found === undefined) {
      return Promise.reject(new Error(`no answer for ${args.join(" ")}`));
    }
    return Promise.resolve(
      typeof found === "string" ? found : JSON.stringify(found),
    );
  });
}

const VERSIONS: Record<string, string> = {
  main1: "0.51.0",
  parent: "0.51.0",
  head: "0.52.0",
  reformat: "0.51.0",
  bump: "0.51.0",
  before: "0.50.0",
};

beforeEach(() => {
  vi.mocked(fileAt).mockImplementation((_api, _repo, path, sha) =>
    Promise.resolve(path === MANIFEST ? VERSIONS[sha] : `${path} at ${sha}`),
  );
  vi.mocked(manifestVersion).mockImplementation((text) => text);
});

const gather = (change: Record<string, unknown> = {}) =>
  gatherReleaseFacts(apiOf(answers(change)), REPO, 42);

describe("the reader of a release pull request", () => {
  it("reads an open pull request against the head of main", async () => {
    expect(await gather()).toEqual({
      repo: REPO,
      pull: {
        state: "open",
        merged: false,
        base: "main",
        headRef: "release-please--branches--main",
        headRepo: REPO,
        author: { login: "github-actions[bot]", type: "Bot" },
        title: "chore(main): release 0.52.0",
        body: "notes",
      },
      head: {
        ...COMMIT,
        files: [
          { path: MANIFEST, status: "modified", mode: "100644" },
          { path: "CHANGELOG.md", status: "modified", mode: "100755" },
        ],
      },
      ahead: { total: 1, commits: ["head"] },
      parentOnMain: true,
      headMoves: ["github-actions[bot]"],
      atParent: { manifest: "0.51.0", changelog: "CHANGELOG.md at parent" },
      atMain: { manifest: "0.51.0", changelog: "CHANGELOG.md at main1" },
      atHead: { manifest: "0.52.0", changelog: "CHANGELOG.md at head" },
      config: "release-please-config.json at main1",
      releaseBase: "bump",
      tag: "bump",
      range: { total: 2, commits: [FEAT, CHORE] },
    });
  });
});

describe("the reader of the state of a pull request", () => {
  it("carries the state of a closed pull request that was never merged", async () => {
    const found = await gather({
      [`${R}/pulls/42`]: { ...PULL, state: "closed" },
    });

    expect([found.pull.state, found.pull.merged]).toEqual(["closed", false]);
  });

  it("reads a merged pull request against the parent of its merge commit", async () => {
    const api = apiOf(
      answers({
        [`${R}/pulls/42`]: { ...PULL, merged: true, mergeCommit: "squash" },
        [`${R}/commits/squash`]: "main1\n",
      }),
    );

    expect((await gatherReleaseFacts(api, REPO, 42)).releaseBase).toBe("bump");
    expect(api.mock.calls.map(([args]) => args[1])).not.toContain(
      `${R}/git/ref/heads/main`,
    );
  });

  it("only reads: every call is a GET of gh api", async () => {
    const api = apiOf(answers());

    await gatherReleaseFacts(api, REPO, 42);

    for (const [args] of api.mock.calls) {
      expect([
        args[0],
        args.filter((arg) => arg.startsWith("-") && arg !== "--paginate"),
      ]).toEqual(["api", ["--jq"]]);
    }
  });

  it.each(["diverged", "behind"])(
    "reads a parent that compares as %s as not on main",
    async (status) => {
      const found = await gather({
        [`${R}/compare/parent...main1?per_page=1`]: `${status}\n`,
      });

      expect(found.parentOnMain).toBe(false);
    },
  );
});

describe("the reader of the last release", () => {
  it("takes the commit of an annotated tag", async () => {
    const found = await gather({
      [`${R}/git/matching-refs/tags/v0.51.0`]: [
        { ref: "refs/tags/v0.51.0", sha: "annotated", type: "tag" },
      ],
      [`${R}/git/tags/annotated`]: "bump\n",
    });

    expect(found.tag).toBe("bump");
  });

  it("reads no tag when no ref has the exact name", async () => {
    const found = await gather({
      [`${R}/git/matching-refs/tags/v0.51.0`]: [],
    });

    expect(found.tag).toBeUndefined();
  });

  it("reads no release base, and no commits, when no commit raised the manifest", async () => {
    const found = await gather({
      [`${R}/commits?sha=main1&path=${MANIFEST}&per_page=30`]: [
        { sha: "reformat", parent: "bump" },
      ],
    });

    expect(found.releaseBase).toBeUndefined();
    expect(found.range).toEqual({ total: 0, commits: [] });
  });

  it("does not take a commit that lowered the manifest to the version", async () => {
    VERSIONS["revert"] = "0.51.0";
    VERSIONS["later"] = "0.60.0";

    const found = await gather({
      [`${R}/commits?sha=main1&path=${MANIFEST}&per_page=30`]: [
        { sha: "revert", parent: "later" },
        { sha: "bump", parent: "before" },
      ],
    });

    expect(found.releaseBase).toBe("bump");
  });

  it("takes the commit that added the manifest", async () => {
    const found = await gather({
      [`${R}/commits?sha=main1&path=${MANIFEST}&per_page=30`]: [
        { sha: "bump", parent: null },
      ],
    });

    expect(found.releaseBase).toBe("bump");
  });

  it("stops at an empty page, so a short list stays shorter than its total", async () => {
    const found = await gather({
      [`${R}/compare/bump...main1?per_page=100&page=2`]: {
        total: 2,
        commits: [],
      },
    });

    expect(found.range).toEqual({ total: 2, commits: [FEAT] });
  });

  it("reads no history when main holds no manifest version", async () => {
    vi.mocked(manifestVersion).mockReturnValue(undefined);

    const found = await gather();

    expect([found.releaseBase, found.tag, found.range]).toEqual([
      undefined,
      undefined,
      { total: 0, commits: [] },
    ]);
  });
});

describe("the reader of the activity log of the release branch", () => {
  const ZERO = "0".repeat(40);

  it("asks for every page of the log", async () => {
    const api = apiOf(answers());

    await gatherReleaseFacts(api, REPO, 42);

    expect(api).toHaveBeenCalledWith([
      "api",
      "--paginate",
      LOG,
      "--jq",
      ".[]|{after,actor:.actor.login}",
    ]);
  });

  it("takes the newest entry whose after is the head, from a later page too", async () => {
    const found = await gather({
      [LOG]: new Pages([
        movesOf(["newer", "github-actions[bot]"]),
        movesOf(["head", "junners"], ["head", "github-actions[bot]"]),
      ]),
    });

    expect(found.headMoves).toEqual(["junners", "github-actions[bot]"]);
  });

  it("puts a move on the first page before an older one on the second", async () => {
    const found = await gather({
      [LOG]: new Pages([
        movesOf(["head", "github-actions[bot]"]),
        movesOf(["head", "junners"]),
      ]),
    });

    expect(found.headMoves).toEqual(["github-actions[bot]", "junners"]);
  });

  it("reads the same after a deletion of the branch", async () => {
    const found = await gather({
      [LOG]: movesOf([ZERO, "junners"], ["head", "github-actions[bot]"]),
    });

    expect(found.headMoves).toEqual(["github-actions[bot]"]);
  });

  it("reads no move from an empty log", async () => {
    expect((await gather({ [LOG]: "" })).headMoves).toEqual([]);
  });

  it("fails, so the command prints no pass, when the log cannot be read", async () => {
    await expect(gather({ [LOG]: undefined })).rejects.toThrow(
      `no answer for api --paginate ${LOG}`,
    );
  });
});
