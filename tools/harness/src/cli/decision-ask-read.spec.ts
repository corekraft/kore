import { describe, expect, it, vi } from "vitest";
import { DecisionError } from "../decision/index.js";
import type { Runner } from "../runtime/index.js";
import { readIssue } from "./decision-ask-read.js";

const ROOT = "/repo";
const TARGET = { idea: "0008", number: "878", repo: "corekraft/kore" };

/** A runner whose one gh call answers with the given code, stdout and stderr. */
function runnerReplying(reply: {
  code: number;
  stdout: string;
  stderr: string;
}) {
  const run = vi.fn<Runner["run"]>(() => Promise.resolve(reply));
  return { runner: { run } satisfies Runner, run };
}

/** A runner whose gh call succeeds and prints the given stdout. */
function runnerPrinting(stdout: string) {
  return runnerReplying({ code: 0, stdout, stderr: "" });
}

describe("readIssue", () => {
  it("reads the body and each comment's body and URL through gh, under the target's repository and the checkout root", async () => {
    const { runner, run } = runnerPrinting(
      JSON.stringify({
        body: "BRIEF",
        comments: [
          { body: "VERDICT ONE", url: "u1" },
          { body: "VERDICT TWO", url: "u2" },
        ],
      }),
    );

    expect(await readIssue(runner, ROOT, TARGET)).toEqual({
      body: "BRIEF",
      comments: [
        { body: "VERDICT ONE", url: "u1" },
        { body: "VERDICT TWO", url: "u2" },
      ],
    });
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "view",
        "878",
        "--repo",
        "corekraft/kore",
        "--json",
        "body,comments",
      ],
      { cwd: ROOT },
    );
  });

  it("refuses a failed gh call, naming the issue and the fix", async () => {
    const { runner } = runnerReplying({
      code: 1,
      stdout: "",
      stderr: "not found\n",
    });

    await expect(readIssue(runner, ROOT, TARGET)).rejects.toThrow(
      new DecisionError(
        "gh issue view failed for issue #878: not found. Check `gh auth status` and that the issue exists.",
      ),
    );
  });
});

describe("readIssue's reading of the gh reply", () => {
  it("reads a comment with no text body as empty, so it counts as no verdict", async () => {
    const { runner } = runnerPrinting(
      JSON.stringify({ body: "BRIEF", comments: [{ url: "u1" }] }),
    );

    expect(await readIssue(runner, ROOT, TARGET)).toEqual({
      body: "BRIEF",
      comments: [{ body: "", url: "u1" }],
    });
  });

  it("keeps the comments in the order gh printed them", async () => {
    const { runner } = runnerPrinting(
      JSON.stringify({
        body: "BRIEF",
        comments: [
          { body: "first", url: "u1" },
          { body: "second", url: "u2" },
        ],
      }),
    );

    expect(
      (await readIssue(runner, ROOT, TARGET)).comments.map(
        (comment) => comment.body,
      ),
    ).toEqual(["first", "second"]);
  });

  it("refuses a comment with no URL, since a verdict on it could not be linked", async () => {
    const { runner } = runnerPrinting(
      JSON.stringify({ body: "BRIEF", comments: [{ body: "VERDICT" }] }),
    );

    await expect(readIssue(runner, ROOT, TARGET)).rejects.toThrow(
      new DecisionError(
        "gh issue view printed a comment with no URL for issue #878, so a verdict on it cannot be linked. Rerun the command; if it persists, check the issue's comments with `gh issue view 878 --json comments`.",
      ),
    );
  });

  it("refuses a reply with no body, since whether the issue is a brief cannot be read", async () => {
    const { runner } = runnerPrinting(JSON.stringify({ comments: [] }));

    await expect(readIssue(runner, ROOT, TARGET)).rejects.toThrow(
      new DecisionError(
        "gh issue view printed no body for issue #878, so whether it is a brief cannot be read. Check the issue on GitHub.",
      ),
    );
  });

  it("refuses a reply that is not JSON, as one with no body", async () => {
    const { runner } = runnerPrinting("not json");

    await expect(readIssue(runner, ROOT, TARGET)).rejects.toThrow(
      new DecisionError(
        "gh issue view printed no body for issue #878, so whether it is a brief cannot be read. Check the issue on GitHub.",
      ),
    );
  });

  it("refuses a reply with no comment list, since its verdicts cannot be read", async () => {
    const { runner } = runnerPrinting(JSON.stringify({ body: "BRIEF" }));

    await expect(readIssue(runner, ROOT, TARGET)).rejects.toThrow(
      new DecisionError(
        "gh issue view printed no comment list for issue #878, so its verdicts cannot be read. Check the issue on GitHub.",
      ),
    );
  });
});
