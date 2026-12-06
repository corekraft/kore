import { describe, expect, it, vi } from "vitest";
import { PageError, publishPage, type PagePorts } from "./page-publish.js";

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

const COMPLETE = `<!doctype html><html><body><main>
<div class="mute"><a href="https://github.com/corekraft/kore/issues/3459">corekraft/kore#3459</a></div>
<div class="tldr"><p><b>In one line:</b> pick.</p><p><b>Recommendation:</b> A.</p><p><b>What it costs you:</b> B.</p></div>
<h2>Intent: why</h2><p>x</p><div class="diagram"><svg></svg></div>
<h2>Your options</h2><div class="card rec"><h3>1 · A<span>recommended</span></h3></div><div class="card"><h3>2 · B</h3></div>
<h2>How to answer</h2><pre>option 1</pre><h2>Evidence</h2><p>e</p>
</main></body></html>`;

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

function listing(branch: Branch, args: readonly string[]): string {
  if (args[1] === "--full-tree") {
    return `100644 blob ${SHA_INDEX}\tindex.html\n040000 tree ${SHA_DECISIONS}\tdecisions\n`;
  }
  const page = branch.pageOnBranch
    ? `100644 blob ${SHA_PAGE_ON_BRANCH}\t3459.html\n`
    : "";
  return `${page}100644 blob ${"0".repeat(40)}\t9999.html\n`;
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
      return listing(branch, args);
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

function fake(branch: Branch, env: PagePorts["env"] = {}) {
  const git = vi.fn(async (args: readonly string[], input?: string) =>
    gitReply(branch, args, input),
  );
  const issue = vi.fn<PagePorts["issue"]>(async () => ({
    number: "3459",
    repo: "corekraft/kore",
  }));
  const ownerItems = vi.fn<PagePorts["ownerItems"]>(async () => [
    { number: 3459, title: "Decision pages" },
  ]);
  const comments = vi.fn<PagePorts["comments"]>(async () => [
    ...branch.commentBodies,
  ]);
  const comment = vi.fn<PagePorts["comment"]>(async () => COMMENT_URL);
  const ports: PagePorts = { env, git, issue, ownerItems, comments, comment };
  return { ports, git, comment };
}

const verbs = (git: ReturnType<typeof fake>["git"]) =>
  git.mock.calls.map(([args]) => args[0]);

describe("publish refuses a page the check rejects, before anything is written", () => {
  it("names the problems and touches neither git nor gh", async () => {
    const f = fake(FRESH);
    await expect(
      publishPage(f.ports, { issue: "3459", html: "<p>empty</p>" }),
    ).rejects.toThrow(/Intent/);
    expect(f.git).not.toHaveBeenCalled();
    expect(f.comment).not.toHaveBeenCalled();
  });
});

describe("publish writes a changed page onto owner-pages", () => {
  it("fetches owner-pages and builds its commit on the fetched head", async () => {
    const f = fake(FRESH);
    await publishPage(f.ports, { issue: "3459", html: COMPLETE });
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
    await publishPage(f.ports, { issue: "3459", html: COMPLETE });
    expect(f.git).toHaveBeenCalledWith([
      "push",
      "origin",
      `${SHA_COMMIT}:refs/heads/owner-pages`,
    ]);
    expect(f.git.mock.calls.flatMap(([args]) => args)).not.toContain("--force");
  });

  it("comments the page link under a sender line, after the push", async () => {
    const f = fake(FRESH);
    const result = await publishPage(f.ports, {
      issue: "3459",
      html: COMPLETE,
    });
    expect(f.comment).toHaveBeenCalledTimes(1);
    const [number, repo, body] = f.comment.mock.calls[0] ?? [];
    expect([number, repo]).toEqual(["3459", "corekraft/kore"]);
    expect(body).toMatch(/^sender: the main session \(decision page publish\)/);
    expect(body).toContain(PAGE_URL);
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
    const f = fake(FRESH, { KORE_ROLE: "decision-page" });
    await expect(
      publishPage(f.ports, { issue: "3459", html: COMPLETE }),
    ).rejects.toThrow(/KORE_AGENT/);
    expect(verbs(f.git)).not.toContain("push");
  });

  it("does not comment when the push fails, so no link points at a page that is not there", async () => {
    const f = fake({ ...FRESH, pushFails: true });
    await expect(
      publishPage(f.ports, { issue: "3459", html: COMPLETE }),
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
