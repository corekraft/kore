// The gh ports of `plan resume`: the issue's comments and main's head are read with read-only gh calls, and the one Resume
// comment is posted or updated in place. The runner answers every call, so this spec starts no process (ADR 0098). Its
// calls name the issue's repository, never the current one, and each is run in the checkout. gh's reply is checked by the
// ranking ask's `succeeded`, which is faked here: the spec reads back the reply and the failure text each call hands it.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import { succeeded } from "./plan-ranking-ask.js";
import { resumePortsOf } from "./plan-resume-gh.js";

vi.mock("./plan-ranking-ask.js", () => ({
  succeeded: vi.fn(),
}));

const ROOT = "/repo";
const ISSUE = { number: "2231", repo: "corekraft/kore" };
const MAIN = "1".repeat(40);
const URL_POSTED =
  "https://github.com/corekraft/kore/issues/2231#issuecomment-5";
const URL_UPDATED =
  "https://github.com/corekraft/kore/issues/2231#issuecomment-77";
const LIST_WHAT = "gh api failed to read the comments on #2231";
const MAIN_WHAT = "gh api failed to read main's head";
const POST_WHAT = "gh issue comment failed for issue #2231";
const UPDATE_WHAT = "gh api failed to update comment 77 on #2231";

interface Reply {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

const OK: Reply = { code: 0, stdout: "", stderr: "" };

beforeEach(() => {
  // The fake passes a successful reply's stdout through, as the real check does.
  vi.mocked(succeeded).mockImplementation((done) => done.stdout);
});

/** A deps whose runner answers each call with the given reply; the runner is returned so each call can be read back. */
function depsWith(reply: Reply = OK) {
  const run = vi.fn((_command: string, _args: readonly string[]) =>
    Promise.resolve(reply),
  );
  const deps = { runner: { run }, env: {} };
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
    const reply = { ...OK, stdout: `${listing}\n` };
    const { deps, run } = depsWith(reply);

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
    expect(succeeded).toHaveBeenCalledWith(reply, LIST_WHAT);
    expect(comments).toEqual([
      { id: 9, body: "a note" },
      { id: 77, body: "the body" },
    ]);
  });

  it("returns no comments for an issue with none, after checking the empty reply", async () => {
    const { deps } = depsWith(OK);

    await expect(resumePortsOf(deps, ROOT, ISSUE).comments()).resolves.toEqual(
      [],
    );
    expect(succeeded).toHaveBeenCalledWith(OK, LIST_WHAT);
  });

  it("refuses a comment line it cannot read, naming the issue and the fix", async () => {
    const { deps } = depsWith({ ...OK, stdout: "not json\n" });

    await expect(resumePortsOf(deps, ROOT, ISSUE).comments()).rejects.toThrow(
      new CommandError(
        'gh returned a comment on #2231 that is not readable ("not json"); rerun the command.',
      ),
    );
  });

  it("hands gh's failed reply and the listing's failure text to succeeded, and raises what it raises", async () => {
    const failed = { code: 1, stdout: "", stderr: "HTTP 404" };
    vi.mocked(succeeded).mockImplementationOnce(() => {
      throw new CommandError("fake: gh failed to list");
    });
    const { deps } = depsWith(failed);

    await expect(resumePortsOf(deps, ROOT, ISSUE).comments()).rejects.toThrow(
      new CommandError("fake: gh failed to list"),
    );
    expect(succeeded).toHaveBeenCalledWith(failed, LIST_WHAT);
  });
});

describe("reading main's head", () => {
  it("reads origin main's commit with one read-only gh call, and checks the reply under the main failure text", async () => {
    const reply = { ...OK, stdout: `${MAIN}\n` };
    const { deps, run } = depsWith(reply);

    const main = await resumePortsOf(deps, ROOT, ISSUE).main();

    expect(run).toHaveBeenCalledWith(
      "gh",
      ["api", "repos/corekraft/kore/commits/main", "--jq", ".sha"],
      { cwd: ROOT },
    );
    expect(succeeded).toHaveBeenCalledWith(reply, MAIN_WHAT);
    expect(main).toBe(MAIN);
  });
});

describe("posting and updating the Resume comment", () => {
  it("posts a new comment with the body on stdin, checks the reply under the post failure text, and returns its URL", async () => {
    const reply = { ...OK, stdout: `${URL_POSTED}\n` };
    const { deps, run } = depsWith(reply);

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
    expect(succeeded).toHaveBeenCalledWith(reply, POST_WHAT);
    expect(url).toBe(URL_POSTED);
  });

  it("updates the one comment in place with a PATCH, its body as JSON on stdin, and checks the reply under the update failure text", async () => {
    const reply = { ...OK, stdout: `${URL_UPDATED}\n` };
    const { deps, run } = depsWith(reply);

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
    expect(succeeded).toHaveBeenCalledWith(reply, UPDATE_WHAT);
    expect(url).toBe(URL_UPDATED);
  });

  it("raises what succeeded raises when gh cannot post, and posts no second comment", async () => {
    const failed = { code: 1, stdout: "", stderr: "403" };
    vi.mocked(succeeded).mockImplementationOnce(() => {
      throw new CommandError("fake: gh failed to post");
    });
    const { deps, run } = depsWith(failed);

    await expect(
      resumePortsOf(deps, ROOT, ISSUE).post("the body"),
    ).rejects.toThrow(new CommandError("fake: gh failed to post"));
    expect(succeeded).toHaveBeenCalledWith(failed, POST_WHAT);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
