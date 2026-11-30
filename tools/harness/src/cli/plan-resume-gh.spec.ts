// The gh ports of `plan resume`: the issue's comments and main's head are read with read-only gh calls, and the one Resume
// comment is posted or updated in place. The runner answers every call, so this spec starts no process (ADR 0098). Its
// calls name the issue's repository, never the current one, and each is run in the checkout.

import { describe, expect, it, vi } from "vitest";
import { CommandError, type CliDeps } from "../runtime/index.js";
import { resumePortsOf } from "./plan-resume-gh.js";

const ROOT = "/repo";
const ISSUE = { number: "2231", repo: "corekraft/kore" };
const MAIN = "1".repeat(40);
const URL_POSTED =
  "https://github.com/corekraft/kore/issues/2231#issuecomment-5";
const URL_UPDATED =
  "https://github.com/corekraft/kore/issues/2231#issuecomment-77";

interface Reply {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

const OK: Reply = { code: 0, stdout: "", stderr: "" };

/** A deps whose runner answers each call with the given reply; the runner is returned so each call can be read back. */
function depsWith(reply: Reply = OK) {
  const run = vi.fn((_command: string, _args: readonly string[]) =>
    Promise.resolve(reply),
  );
  const deps = { runner: { run }, env: {} } as unknown as CliDeps;
  return { deps, run };
}

describe("reading the issue's comments", () => {
  it("lists them with one read-only gh call on the issue's repository, and returns each id and body", async () => {
    const listing = [
      JSON.stringify({ id: 9, user: { login: "junners" }, body: "a note" }),
      JSON.stringify({
        id: 77,
        user: { login: "writer-bot" },
        body: "the body",
      }),
    ].join("\n");
    const { deps, run } = depsWith({ ...OK, stdout: `${listing}\n` });

    const comments = await resumePortsOf(deps, ROOT, ISSUE).comments();

    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "api",
        "repos/corekraft/kore/issues/2231/comments",
        "--paginate",
        "--jq",
        ".[] | tojson",
      ],
      { cwd: ROOT },
    );
    expect(comments).toEqual([
      { id: 9, body: "a note" },
      { id: 77, body: "the body" },
    ]);
  });

  it("returns no comments for an issue with none", async () => {
    const { deps } = depsWith(OK);

    await expect(resumePortsOf(deps, ROOT, ISSUE).comments()).resolves.toEqual(
      [],
    );
  });

  it("refuses a comment line it cannot read, naming the issue and the fix", async () => {
    const { deps } = depsWith({ ...OK, stdout: "not json\n" });

    await expect(resumePortsOf(deps, ROOT, ISSUE).comments()).rejects.toThrow(
      new CommandError(
        'gh returned a comment on #2231 that is not readable ("not json"); rerun the command.',
      ),
    );
  });

  it("names the failure and the fix when gh cannot read the comments", async () => {
    const { deps } = depsWith({ code: 1, stdout: "", stderr: "HTTP 404" });

    await expect(resumePortsOf(deps, ROOT, ISSUE).comments()).rejects.toThrow(
      new CommandError(
        "gh api failed to read the comments on #2231: HTTP 404. Check `gh auth status`, then rerun the same command.",
      ),
    );
  });
});

describe("reading main's head", () => {
  it("reads origin main's commit with one read-only gh call on the issue's repository", async () => {
    const { deps, run } = depsWith({ ...OK, stdout: `${MAIN}\n` });

    const main = await resumePortsOf(deps, ROOT, ISSUE).main();

    expect(run).toHaveBeenCalledWith(
      "gh",
      ["api", "repos/corekraft/kore/commits/main", "--jq", ".sha"],
      { cwd: ROOT },
    );
    expect(main).toBe(MAIN);
  });
});

describe("posting and updating the Resume comment", () => {
  it("posts a new comment with the body on stdin, and returns its URL", async () => {
    const { deps, run } = depsWith({ ...OK, stdout: `${URL_POSTED}\n` });

    const url = await resumePortsOf(deps, ROOT, ISSUE).post("the body");

    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "comment",
        "2231",
        "--repo",
        "corekraft/kore",
        "--body-file",
        "-",
      ],
      { cwd: ROOT, input: "the body" },
    );
    expect(url).toBe(URL_POSTED);
  });

  it("updates the one comment in place with a PATCH, its body as JSON on stdin", async () => {
    const { deps, run } = depsWith({ ...OK, stdout: `${URL_UPDATED}\n` });

    const url = await resumePortsOf(deps, ROOT, ISSUE).update(77, "the body");

    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "api",
        "--method",
        "PATCH",
        "repos/corekraft/kore/issues/comments/77",
        "--input",
        "-",
        "--jq",
        ".html_url",
      ],
      { cwd: ROOT, input: JSON.stringify({ body: "the body" }) },
    );
    expect(url).toBe(URL_UPDATED);
  });

  it("names the failure when gh cannot post the comment, and posts no second one", async () => {
    const { deps, run } = depsWith({ code: 1, stdout: "", stderr: "403" });

    await expect(
      resumePortsOf(deps, ROOT, ISSUE).post("the body"),
    ).rejects.toThrow(
      new CommandError(
        "gh issue comment failed for issue #2231: 403. Check `gh auth status`, then rerun the same command.",
      ),
    );
    expect(run).toHaveBeenCalledTimes(1);
  });
});
