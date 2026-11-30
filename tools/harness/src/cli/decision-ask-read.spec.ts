import { describe, expect, it, vi } from "vitest";
import { DecisionError } from "../decision/index.js";
import type { Runner } from "../runtime/index.js";
import { issueReadOf, readIssue } from "./decision-ask-commands.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  askOutsideProductOn: vi.fn(),
  askOwner: vi.fn(),
  decisionFlagOn: vi.fn(),
}));
vi.mock("../flag/index.js");
vi.mock("../idea/index.js");
vi.mock("./ledger-commands.js");
vi.mock("./text-option.js");
vi.mock("./decision-help.js");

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

describe("readIssue", () => {
  it("reads the body and the comment bodies through gh, under the target's repository and the checkout root", async () => {
    const { runner, run } = runnerReplying({
      code: 0,
      stdout: JSON.stringify({
        body: "BRIEF",
        comments: [
          { body: "VERDICT ONE", url: "u1" },
          { body: "VERDICT TWO", url: "u2" },
        ],
      }),
      stderr: "",
    });

    expect(await readIssue(runner, ROOT, TARGET)).toEqual({
      body: "BRIEF",
      comments: ["VERDICT ONE", "VERDICT TWO"],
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

describe("issueReadOf", () => {
  it("reads a comment with no text body as empty, so it counts as no verdict", () => {
    expect(
      issueReadOf(
        JSON.stringify({ body: "BRIEF", comments: [{ url: "u1" }] }),
        "878",
      ),
    ).toEqual({ body: "BRIEF", comments: [""] });
  });

  it("keeps the comments in the order gh printed them", () => {
    expect(
      issueReadOf(
        JSON.stringify({
          body: "BRIEF",
          comments: [{ body: "first" }, { body: "second" }],
        }),
        "878",
      ).comments,
    ).toEqual(["first", "second"]);
  });

  it("refuses a reply with no body, since whether the issue is a brief cannot be read", () => {
    expect(() => issueReadOf(JSON.stringify({ comments: [] }), "878")).toThrow(
      new DecisionError(
        "gh issue view printed no body for issue #878, so whether it is a brief cannot be read. Check the issue on GitHub.",
      ),
    );
  });

  it("refuses a reply that is not JSON, as one with no body", () => {
    expect(() => issueReadOf("not json", "878")).toThrow(
      "gh issue view printed no body for issue #878",
    );
  });

  it("refuses a reply with no comment list, since its verdicts cannot be read", () => {
    expect(() => issueReadOf(JSON.stringify({ body: "BRIEF" }), "878")).toThrow(
      new DecisionError(
        "gh issue view printed no comment list for issue #878, so its verdicts cannot be read. Check the issue on GitHub.",
      ),
    );
  });
});
