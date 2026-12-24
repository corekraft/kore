import { beforeEach, describe, expect, it, vi } from "vitest";
import { PageError } from "../decision/index.js";
import { findingsOf, scanArgs } from "../evidence/index.js";
import { IdeaError, numberedIssue } from "../idea/index.js";
import { contextWith } from "./command-support.js";
import { pagePorts } from "./decision-page-ports.js";

vi.mock("../idea/index.js", async (importOriginal) => ({
  IdeaError: (await importOriginal<typeof import("../idea/index.js")>())
    .IdeaError,
  numberedIssue: vi.fn(),
}));

vi.mock("../evidence/index.js", () => ({
  FINDINGS_EXIT: 183,
  findingsOf: vi.fn(),
  scanArgs: vi.fn(() => ["stdin", "--json"]),
}));

const ROOT = "/repo";
type Reply = { code: number; stdout: string; stderr: string };

function fakeContext(
  reply: (command: string, args: readonly string[]) => Reply,
  env: Record<string, string> = { KORE_ROLE: "decision-page" },
) {
  const run = vi.fn(async (command: string, args: readonly string[]) =>
    reply(command, args),
  );
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: { run },
    env,
    cwd: ROOT,
    stdout: vi.fn(),
    stderr: vi.fn(),
  };
  return { run, ports: pagePorts(contextWith(deps), ROOT) };
}

const ok = (stdout = ""): Reply => ({ code: 0, stdout, stderr: "" });
const failed = (stderr: string): Reply => ({ code: 1, stdout: "", stderr });

beforeEach(() => {
  vi.mocked(numberedIssue).mockResolvedValue({
    number: "3459",
    repo: "corekraft/kore",
  });
});

describe("the git port runs git in the repository, with optional stdin", () => {
  it("runs git from the root and returns its output", async () => {
    const { run, ports } = fakeContext(() => ok("abc\n"));
    expect(await ports.git(["rev-parse", "HEAD"])).toBe("abc\n");
    expect(run).toHaveBeenCalledWith("git", ["rev-parse", "HEAD"], {
      cwd: ROOT,
      env: { KORE_ROLE: "decision-page" },
    });
  });

  it("passes the input to git when there is one, for hash-object and mktree", async () => {
    const { run, ports } = fakeContext(() => ok("sha\n"));
    await ports.git(["mktree"], "entries");
    expect(run).toHaveBeenCalledWith("git", ["mktree"], {
      cwd: ROOT,
      env: { KORE_ROLE: "decision-page" },
      input: "entries",
    });
  });

  it("drops the GIT_* variables a hook inherited, so git runs in the root it was given", async () => {
    const { run, ports } = fakeContext(() => ok("abc\n"), {
      KORE_ROLE: "decision-page",
      GIT_DIR: "/elsewhere/.git",
      GIT_INDEX_FILE: "/elsewhere/index",
    });
    await ports.git(["rev-parse", "HEAD"]);
    expect(run).toHaveBeenCalledWith("git", ["rev-parse", "HEAD"], {
      cwd: ROOT,
      env: { KORE_ROLE: "decision-page" },
    });
  });

  it("refuses a failed git call with its message and what to check, writing nothing", async () => {
    const { ports } = fakeContext(() =>
      failed("fatal: unable to access origin"),
    );
    await expect(
      ports.git(["push", "origin", "abc:refs/heads/owner-pages"]),
    ).rejects.toThrow(PageError);
    await expect(
      ports.git(["push", "origin", "abc:refs/heads/owner-pages"]),
    ).rejects.toThrow(
      /fatal: unable to access origin.*origin is reachable.*writes nothing/s,
    );
  });
});

describe("the open-issues port lists every open issue in the repository", () => {
  it("returns each open issue's number and title", async () => {
    const { ports } = fakeContext(() =>
      ok(
        '[{"number":3280,"title":"Backup bucket"},{"number":1923,"title":"Owner items"}]',
      ),
    );
    expect(await ports.openIssues("corekraft/kore")).toEqual([
      { number: 3280, title: "Backup bucket" },
      { number: 1923, title: "Owner items" },
    ]);
  });

  it("asks gh once, for open issues with no label filter and a limit that reaches every one", async () => {
    const { run, ports } = fakeContext(() => ok("[]"));
    await ports.openIssues("corekraft/kore");
    expect(run).toHaveBeenCalledTimes(1);
    const [, args] = run.mock.calls[0] ?? [];
    expect(args).toEqual([
      "issue",
      "list",
      "--repo",
      "corekraft/kore",
      "--state",
      "open",
      "--limit",
      "1000",
      "--json",
      "number,title",
    ]);
  });

  it("refuses an unreadable list, so the index is never written from a guess", async () => {
    const { ports } = fakeContext(() => failed("HTTP 502"));
    await expect(ports.openIssues("corekraft/kore")).rejects.toThrow(
      /issue list.*HTTP 502/s,
    );
  });

  it("refuses a list gh printed that is not JSON", async () => {
    const { ports } = fakeContext(() => ok("not json"));
    await expect(ports.openIssues("corekraft/kore")).rejects.toThrow(PageError);
  });
});

describe("the comment ports read and post an issue's comments", () => {
  it("returns each comment body on the issue", async () => {
    const { ports } = fakeContext(() =>
      ok('{"comments":[{"body":"first"},{"body":"second"}]}'),
    );
    expect(await ports.comments("3459", "corekraft/kore")).toEqual([
      "first",
      "second",
    ]);
  });

  it("posts the body with --body and returns the comment's URL", async () => {
    const { run, ports } = fakeContext(() =>
      ok("https://github.com/corekraft/kore/issues/3459#issuecomment-9\n"),
    );
    const url = await ports.comment(
      "3459",
      "corekraft/kore",
      "sender: the main session (x)\n\nbody",
    );
    expect(url).toBe(
      "https://github.com/corekraft/kore/issues/3459#issuecomment-9",
    );
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "comment",
        "3459",
        "--repo",
        "corekraft/kore",
        "--body",
        "sender: the main session (x)\n\nbody",
      ],
      { cwd: ROOT },
    );
  });

  it("refuses a failed comment, telling the author to check gh auth", async () => {
    const { ports } = fakeContext(() => failed("HTTP 403"));
    await expect(ports.comment("3459", "corekraft/kore", "x")).rejects.toThrow(
      /gh auth status/,
    );
  });
});

describe("a comment read that fails names the issue to check", () => {
  it("says to check the issue number", async () => {
    const { ports } = fakeContext(() => failed("Could not resolve"));
    await expect(ports.comments("999999", "corekraft/kore")).rejects.toThrow(
      /Check the issue number 999999.*gh auth status/s,
    );
  });
});

describe("the issue-read port reads one issue of this repository", () => {
  it("returns the state and the url gh gives", async () => {
    const { run, ports } = fakeContext(() =>
      ok('{"state":"OPEN","url":"https://github.com/corekraft/kore/issues/7"}'),
    );
    expect(await ports.readIssue("7")).toEqual({
      state: "OPEN",
      url: "https://github.com/corekraft/kore/issues/7",
    });
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "7", "--repo", "corekraft/kore", "--json", "state,url"],
      { cwd: ROOT },
    );
  });

  it("returns gh's reason for an issue it cannot read", async () => {
    const { ports } = fakeContext(() => failed("Could not resolve\n"));
    expect(await ports.readIssue("999999")).toEqual({
      error: "Could not resolve",
    });
  });
});

const scanned = (reply: Reply) => {
  const fake = fakeContext(() => reply);
  return { ...fake, done: fake.ports.scan("index.html", "<html></html>") };
};

describe("the scan port runs the pinned secret scanner over one file's text", () => {
  it("feeds the text to trufflehog on stdin through the runner, and passes a clean one", async () => {
    const { run, done } = scanned(ok());
    await expect(done).resolves.toBeUndefined();
    expect(run).toHaveBeenCalledWith("trufflehog", ["stdin", "--json"], {
      cwd: ROOT,
      input: "<html></html>",
    });
  });

  it("each secret scan uses the same rules: the page scan is handed the scan args of the repository root", async () => {
    const { run, done } = scanned(ok());
    await expect(done).resolves.toBeUndefined();
    expect(scanArgs).toHaveBeenCalledWith(ROOT);
    expect(run).toHaveBeenCalledWith("trufflehog", ["stdin", "--json"], {
      cwd: ROOT,
      input: "<html></html>",
    });
  });

  it("each secret scan uses the same rules: a missing rule file refuses the page before the scanner starts", async () => {
    vi.mocked(scanArgs).mockImplementationOnce(() => {
      throw new Error(
        "The secret scan has no rule file at /repo/tools/image-secret-scan/rules.yaml, so nothing is scanned.",
      );
    });
    const { run, done } = scanned(ok());
    await expect(done).rejects.toThrow(
      "has no rule file at /repo/tools/image-secret-scan/rules.yaml",
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a finding, naming the file and the rule and never the secret", async () => {
    vi.mocked(findingsOf).mockReturnValue([
      { detector: "Github", raw: "SECRET-VALUE" },
    ]);
    const { done } = scanned({
      code: 183,
      stdout: "SECRET-VALUE",
      stderr: "SECRET-VALUE",
    });
    await expect(done).rejects.toThrow(
      "The secret scan flagged index.html (rule Github), so nothing was written. Remove the secret from the page file or the issue title, then rerun `decision page publish`.",
    );
    await expect(done).rejects.not.toThrow(/SECRET-VALUE/);
  });

  it("refuses a finding the scanner does not name", async () => {
    vi.mocked(findingsOf).mockReturnValue([]);
    const { done } = scanned({ code: 183, stdout: "", stderr: "" });
    await expect(done).rejects.toThrow(/index\.html \(rule not named\)/);
  });

  it.each([127, 124, 1])(
    "refuses when the scanner cannot run, exit %i",
    async (code) => {
      const { done } = scanned({ code, stdout: "", stderr: "SECRET-VALUE" });
      await expect(done).rejects.toThrow(PageError);
      await expect(done).rejects.toThrow(
        `The secret scan could not scan index.html (exit ${code}), so nothing was written. Install the pinned scanner with \`mise install\`, then rerun \`decision page publish\`.`,
      );
    },
  );
});

describe("the issue port resolves an issue to its repository, and the env is the command's", () => {
  it("delegates to numberedIssue with the root and the number", async () => {
    const { ports } = fakeContext(() => ok());
    expect(await ports.issue("3459")).toEqual({
      number: "3459",
      repo: "corekraft/kore",
    });
    expect(numberedIssue).toHaveBeenCalledWith(expect.anything(), ROOT, "3459");
  });

  it("names this command, not idea sync, when the repository cannot be resolved", async () => {
    vi.mocked(numberedIssue).mockRejectedValue(
      new IdeaError("rerun `harness idea sync`"),
    );
    const { ports } = fakeContext(() => ok());
    const refused = ports.issue("3459");
    await expect(refused).rejects.toThrow(PageError);
    await expect(refused).rejects.toThrow(
      /gh auth status.*decision page publish/s,
    );
    await expect(refused).rejects.not.toThrow(/idea sync/);
  });

  it("lets an error it does not know through", async () => {
    vi.mocked(numberedIssue).mockRejectedValue(new TypeError("bug"));
    const { ports } = fakeContext(() => ok());
    await expect(ports.issue("3459")).rejects.toThrow(TypeError);
  });

  it("passes the command's environment so the sender line names its role", () => {
    const { ports } = fakeContext(() => ok());
    expect(ports.env).toEqual({ KORE_ROLE: "decision-page" });
  });
});
