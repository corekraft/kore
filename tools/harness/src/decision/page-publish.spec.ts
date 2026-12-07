import { describe, expect, it, vi } from "vitest";
import { signedBody } from "../sender/index.js";
import { renderIndex } from "./page-index.js";
import { PageError, publishPage, type PagePorts } from "./page-publish.js";
import {
  parseTree,
  renderTree,
  withEntry,
  type TreeEntry,
} from "./page-tree.js";

vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));
vi.mock("./page-index.js", () => ({ renderIndex: vi.fn() }));
vi.mock("./page-live-runs.js", () => ({ refuseUnscheduledRuns: vi.fn() }));
vi.mock("./page-tree.js", () => ({
  parseTree: vi.fn(),
  renderTree: vi.fn(),
  withEntry: vi.fn(),
}));

const SHA_PARENT = "1".repeat(40);
const SHA_DECISIONS = "2".repeat(40);
const SHA_INDEX = "3".repeat(40);
const SHA_PAGE_ON_BRANCH = "4".repeat(40);
const SHA_NEW_PAGE = "5".repeat(40);
const SHA_NEW_INDEX = "6".repeat(40);
const SHA_NEW_DECISIONS = "7".repeat(40);
const SHA_NEW_ROOT = "8".repeat(40);
const SHA_COMMIT = "9".repeat(40);
const COMMENT_URL =
  "https://github.com/corekraft/kore/issues/3459#issuecomment-1";
const PAGE_URL = "https://corekraft.github.io/kore/decisions/3459.html";
const COMPLETE = "<html>the page as the author wrote it</html>";
const SIGNED_BODY =
  "sender: the main session (decision page publish)\n\nThe page";
const ROOT_LISTING = "root-listing";

interface Branch {
  readonly pageOnBranch: boolean;
  readonly commentBodies: readonly string[];
  readonly pushFails: boolean;
}

const FRESH: Branch = {
  pageOnBranch: false,
  commentBodies: [],
  pushFails: false,
};

const entry = (type: string, sha: string, name: string): TreeEntry => ({
  mode: type === "tree" ? "040000" : "100644",
  type,
  sha,
  name,
});

const ROOT_ENTRIES = [
  entry("blob", SHA_INDEX, "index.html"),
  entry("tree", SHA_DECISIONS, "decisions"),
];
const DECISIONS_ON = [
  entry("blob", SHA_PAGE_ON_BRANCH, "3459.html"),
  entry("blob", "0".repeat(40), "9999.html"),
];
const DECISIONS_OFF = [entry("blob", "0".repeat(40), "9999.html")];

function listingOf(branch: Branch, args: readonly string[]): string {
  if (args[1] === "--full-tree") {
    return ROOT_LISTING;
  }
  return branch.pageOnBranch ? "decisions-on" : "decisions-off";
}

function gitReply(
  branch: Branch,
  args: readonly string[],
  input: string | undefined,
): string {
  switch (args[0]) {
    case "fetch":
      return "";
    case "rev-parse":
      return `${SHA_PARENT}\n`;
    case "ls-tree":
      return listingOf(branch, args);
    case "hash-object":
      if (input === COMPLETE) {
        return `${branch.pageOnBranch ? SHA_PAGE_ON_BRANCH : SHA_NEW_PAGE}\n`;
      }
      return `${SHA_NEW_INDEX}\n`;
    case "mktree":
      return input?.includes("3459.html") === true
        ? `${SHA_NEW_DECISIONS}\n`
        : `${SHA_NEW_ROOT}\n`;
    case "commit-tree":
      return `${SHA_COMMIT}\n`;
    case "push":
      if (branch.pushFails) {
        throw new PageError("push refused: non-fast-forward");
      }
      return "";
    default:
      throw new Error(`unexpected git ${args.join(" ")}`);
  }
}

function stubTree(): void {
  const listings: Record<string, TreeEntry[]> = {
    [ROOT_LISTING]: ROOT_ENTRIES,
    "decisions-on": DECISIONS_ON,
    "decisions-off": DECISIONS_OFF,
  };
  vi.mocked(parseTree).mockImplementation((listing) => listings[listing] ?? []);
  vi.mocked(renderTree).mockImplementation((entries) =>
    entries.map((item) => item.name).join(","),
  );
  vi.mocked(withEntry).mockImplementation((entries, added) => [
    ...entries.filter((item) => item.name !== added.name),
    added,
  ]);
  vi.mocked(renderIndex).mockReturnValue("index-html");
}

function fake(branch: Branch, env: PagePorts["env"] = {}) {
  stubTree();
  vi.mocked(signedBody).mockReturnValue({ body: SIGNED_BODY });
  const git = vi.fn(async (args: readonly string[], input?: string) =>
    gitReply(branch, args, input),
  );
  const issue = vi.fn<PagePorts["issue"]>(async () => ({
    number: "3459",
    repo: "corekraft/kore",
  }));
  const openIssues = vi.fn<PagePorts["openIssues"]>(async () => [
    { number: 3459, title: "Decision pages" },
    { number: 9999, title: "An older page" },
    { number: 42, title: "An issue with no page" },
  ]);
  const comments = vi.fn<PagePorts["comments"]>(async () => [
    ...branch.commentBodies,
  ]);
  const comment = vi.fn<PagePorts["comment"]>(async () => COMMENT_URL);
  const readIssue = vi.fn<PagePorts["readIssue"]>();
  const ports: PagePorts = {
    env,
    git,
    issue,
    readIssue,
    scan: vi.fn(async () => undefined),
    openIssues,
    comments,
    comment,
  };
  return { ports, git, comment, comments };
}

const verbs = (git: ReturnType<typeof fake>["git"]) =>
  git.mock.calls.map(([args]) => args[0]);

describe("publish writes a changed page onto owner-pages", () => {
  it("fetches owner-pages and builds its commit on the fetched head", async () => {
    const f = fake(FRESH);
    await publishPage(f.ports, { issue: "3459", html: COMPLETE, research: [] });
    expect(f.git).toHaveBeenCalledWith([
      "fetch",
      "--quiet",
      "origin",
      "+refs/heads/owner-pages:refs/remotes/origin/owner-pages",
    ]);
    expect(f.git).toHaveBeenCalledWith([
      "commit-tree",
      SHA_NEW_ROOT,
      "-p",
      SHA_PARENT,
      "-m",
      "docs(decision): publish the owner page for #3459",
    ]);
  });

  it("pushes the new commit to owner-pages and never forces", async () => {
    const f = fake(FRESH);
    await publishPage(f.ports, { issue: "3459", html: COMPLETE, research: [] });
    expect(f.git).toHaveBeenCalledWith([
      "push",
      "origin",
      `${SHA_COMMIT}:refs/heads/owner-pages`,
    ]);
    expect(f.git.mock.calls.flatMap(([args]) => args)).not.toContain("--force");
  });

  it("regenerates the index from the open issues that have a page, this one included, and leaves out an open issue with none", async () => {
    const f = fake(FRESH);
    await publishPage(f.ports, { issue: "3459", html: COMPLETE, research: [] });
    expect(renderIndex).toHaveBeenCalledWith([
      { number: 3459, title: "Decision pages" },
      { number: 9999, title: "An older page" },
    ]);
  });
});

describe("publish reads the issue before it writes anything", () => {
  it("pushes nothing and posts nothing for an issue it cannot read", async () => {
    const f = fake(FRESH);
    f.comments.mockRejectedValueOnce(new PageError("no such issue"));
    await expect(
      publishPage(f.ports, { issue: "3459", html: COMPLETE, research: [] }),
    ).rejects.toThrow("no such issue");
    expect(verbs(f.git)).not.toContain("commit-tree");
    expect(verbs(f.git)).not.toContain("push");
    expect(f.comment).not.toHaveBeenCalled();
  });
});

describe("publish comments only once the push has landed", () => {
  it("comments the page link under a sender line, after the push", async () => {
    const f = fake(FRESH);
    const result = await publishPage(f.ports, {
      issue: "3459",
      html: COMPLETE,
      research: [],
    });
    expect(f.comment).toHaveBeenCalledTimes(1);
    const [number, repo, body] = f.comment.mock.calls[0] ?? [];
    expect([number, repo]).toEqual(["3459", "corekraft/kore"]);
    expect(signedBody).toHaveBeenCalledWith(
      {},
      "decision page publish",
      expect.stringContaining(PAGE_URL),
    );
    expect(body).toBe(SIGNED_BODY);
    const pushed = f.git.mock.invocationCallOrder[verbs(f.git).indexOf("push")];
    expect(pushed ?? 0).toBeLessThan(
      f.comment.mock.invocationCallOrder[0] ?? 0,
    );
    expect(result).toEqual({
      state: "published",
      pageUrl: PAGE_URL,
      commitSha: SHA_COMMIT,
      commentUrl: COMMENT_URL,
    });
  });

  it("refuses before any push when the sender line cannot be written", async () => {
    const f = fake(FRESH);
    vi.mocked(signedBody).mockReturnValueOnce({
      error: "KORE_ROLE is set but KORE_AGENT is not",
    });
    await expect(
      publishPage(f.ports, { issue: "3459", html: COMPLETE, research: [] }),
    ).rejects.toThrow(/KORE_AGENT/);
    expect(verbs(f.git)).not.toContain("push");
  });

  it("does not comment when the push fails, so no link points at a page that is not there", async () => {
    const f = fake({ ...FRESH, pushFails: true });
    await expect(
      publishPage(f.ports, { issue: "3459", html: COMPLETE, research: [] }),
    ).rejects.toThrow(/push refused/);
    expect(f.comment).not.toHaveBeenCalled();
  });
});

describe("a rerun of an unchanged page writes nothing", () => {
  const unchanged = { ...FRESH, pageOnBranch: true };

  it("makes no commit, no push and no comment when the link is already on the issue", async () => {
    const f = fake({ ...unchanged, commentBodies: [`x\n\n${PAGE_URL}`] });
    const result = await publishPage(f.ports, {
      issue: "3459",
      html: COMPLETE,
      research: [],
    });
    expect(result).toEqual({ state: "unchanged", pageUrl: PAGE_URL });
    expect(verbs(f.git)).not.toContain("commit-tree");
    expect(verbs(f.git)).not.toContain("push");
    expect(f.comment).not.toHaveBeenCalled();
  });

  it("posts the missing link, and commits nothing, when the page is on the branch but was never announced", async () => {
    const f = fake({ ...unchanged, commentBodies: ["unrelated"] });
    const result = await publishPage(f.ports, {
      issue: "3459",
      html: COMPLETE,
      research: [],
    });
    expect(result).toEqual({
      state: "commented",
      pageUrl: PAGE_URL,
      commentUrl: COMMENT_URL,
    });
    expect(verbs(f.git)).not.toContain("commit-tree");
    expect(f.comment).toHaveBeenCalledTimes(1);
  });
});
