import { beforeEach, describe, expect, it, vi } from "vitest";
import { PageError } from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import { contextWith } from "./command-support.js";
import { pagePorts } from "./decision-page-ports.js";

vi.mock("../idea/index.js", () => ({ numberedIssue: vi.fn() }));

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

describe("the owner-items port lists open issues under each owner label", () => {
  it("merges the one-way-wait and ready-for-human issues, each once", async () => {
    const { ports } = fakeContext((_command, args) => {
      const label = args[args.indexOf("--label") + 1];
      return label === "decision:one-way-wait"
        ? ok('[{"number":3280,"title":"Backup bucket"}]')
        : ok(
            '[{"number":3280,"title":"Backup bucket"},{"number":1923,"title":"Owner items"}]',
          );
    });
    expect(await ports.ownerItems("corekraft/kore")).toEqual([
      { number: 3280, title: "Backup bucket" },
      { number: 1923, title: "Owner items" },
    ]);
  });

  it("lists open issues in the repository, asking for every one", async () => {
    const { run, ports } = fakeContext(() => ok("[]"));
    await ports.ownerItems("corekraft/kore");
    const [, args] = run.mock.calls[0] ?? [];
    expect(args).toEqual([
      "issue",
      "list",
      "--repo",
      "corekraft/kore",
      "--state",
      "open",
      "--label",
      "decision:one-way-wait",
      "--limit",
      "500",
      "--json",
      "number,title",
    ]);
  });

  it("refuses an unreadable list, naming the label, so the index is never written from a guess", async () => {
    const { ports } = fakeContext(() => failed("HTTP 502"));
    await expect(ports.ownerItems("corekraft/kore")).rejects.toThrow(
      /issue list.*HTTP 502/s,
    );
  });

  it("refuses a list gh printed that is not JSON", async () => {
    const { ports } = fakeContext(() => ok("not json"));
    await expect(ports.ownerItems("corekraft/kore")).rejects.toThrow(PageError);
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

describe("the issue port resolves an issue to its repository, and the env is the command's", () => {
  it("delegates to numberedIssue with the root and the number", async () => {
    const { ports } = fakeContext(() => ok());
    expect(await ports.issue("3459")).toEqual({
      number: "3459",
      repo: "corekraft/kore",
    });
    expect(numberedIssue).toHaveBeenCalledWith(expect.anything(), ROOT, "3459");
  });

  it("passes the command's environment so the sender line names its role", () => {
    const { ports } = fakeContext(() => ok());
    expect(ports.env).toEqual({ KORE_ROLE: "decision-page" });
  });
});
