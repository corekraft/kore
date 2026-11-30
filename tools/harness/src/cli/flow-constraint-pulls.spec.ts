import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { pullRequestsOf } from "./flow-constraint-pulls.js";

// The runner is the one side effect this reader has, so it is the fake; nothing else here is stubbed.
const ASOF = new Date("2026-11-29T00:00:00Z");

/** One gh answer: its exit code, stdout and stderr. */
interface Answer {
  code?: number;
  stdout?: string;
  stderr?: string;
}

/** The labels of one issue as gh prints them, or the answer gh gives for it instead. */
type IssueAnswer = string[] | Answer;

/**
 * A runner for this reader's gh calls. The `gh pr list` calls answer in order from `listings`; each
 * `gh issue view <n>` answers from `issues`, and an issue the table omits is refused, so a test sees the read.
 */
function runnerWith(
  listings: Answer[],
  issues: Record<number, IssueAnswer> = {},
) {
  const pending = [...listings];
  return vi.fn<Runner["run"]>((_command, args) => {
    if (args[0] === "issue") {
      const answer = issues[Number(args[2])];
      if (answer === undefined) {
        return Promise.resolve({
          code: 1,
          stdout: "",
          stderr: `Could not resolve to an Issue with the number of ${args[2]}`,
        });
      }
      return Promise.resolve(
        Array.isArray(answer)
          ? {
              code: 0,
              stdout: JSON.stringify({
                number: Number(args[2]),
                labels: answer.map((name) => ({ name })),
              }),
              stderr: "",
            }
          : {
              code: answer.code ?? 0,
              stdout: answer.stdout ?? "{}",
              stderr: answer.stderr ?? "",
            },
      );
    }
    const next = pending.shift() ?? {};
    return Promise.resolve({
      code: next.code ?? 0,
      stdout: next.stdout ?? "[]",
      stderr: next.stderr ?? "",
    });
  });
}

const contextOf = (run: ReturnType<typeof runnerWith>) =>
  contextWith({ runner: { run } });

/** The pull requests of a reader that succeeds; a refusal throws with its message, so a test that expects one never reaches here. */
async function listed(context: ReturnType<typeof contextOf>) {
  const result = await pullRequestsOf(context, ASOF);
  if ("error" in result) {
    throw new Error(result.error);
  }
  return result;
}

/** The issue numbers of the `gh issue view` calls, in the order they were made. */
const viewed = (run: ReturnType<typeof runnerWith>) =>
  run.mock.calls
    .filter(([, args]) => args[0] === "issue")
    .map(([, args]) => args[2]);

/** One pull request as gh prints it: it refs issue 12, and carries a label of its own that is not a lane. */
const RAW = {
  number: 7,
  createdAt: "2026-11-20T10:00:00Z",
  closedAt: null,
  mergedAt: null,
  body: "Refs #12.",
  labels: [{ name: "ready-for-agent" }],
  reviews: [
    { state: "APPROVED", submittedAt: "2026-11-25T09:00:00Z" },
    { state: "PENDING", submittedAt: null },
  ],
};

/** Issue 12 is in the measure lane, as its own labels say. */
const ISSUE_12 = { 12: ["plan18-measure", "ready-for-agent"] };

describe("flow constraint pull requests: what it reads (#2167)", () => {
  it("lists the open pull requests, then those closed since the day before as-of, through gh", async () => {
    const run = runnerWith([{}, {}]);
    await pullRequestsOf(contextOf(run), ASOF);
    expect(run).toHaveBeenNthCalledWith(1, "gh", [
      "pr",
      "list",
      "--repo",
      "corekraft/kore",
      "--limit",
      "1000",
      "--json",
      "number,createdAt,closedAt,mergedAt,reviews,body",
      "--state",
      "open",
    ]);
    expect(run).toHaveBeenNthCalledWith(2, "gh", [
      "pr",
      "list",
      "--repo",
      "corekraft/kore",
      "--limit",
      "1000",
      "--json",
      "number,createdAt,closedAt,mergedAt,reviews,body",
      "--state",
      "closed",
      "--search",
      "closed:>=2026-11-28",
    ]);
  });

  it("writes nothing: it only lists pull requests and views issues", async () => {
    const run = runnerWith([{ stdout: JSON.stringify([RAW]) }, {}], ISSUE_12);
    await pullRequestsOf(contextOf(run), ASOF);
    for (const [command, args] of run.mock.calls) {
      expect(command).toBe("gh");
      expect(["pr list", "issue view"]).toContain(`${args[0]} ${args[1]}`);
      expect(args).not.toContain("create");
      expect(args).not.toContain("merge");
      expect(args).not.toContain("edit");
    }
  });
});

describe("flow constraint pull requests: what each one carries (#2167)", () => {
  it("gives each pull request its number, its creation, the labels of the issue it refs, and its submitted reviews", async () => {
    const run = runnerWith([{ stdout: JSON.stringify([RAW]) }, {}], ISSUE_12);
    const pulls = await listed(contextOf(run));
    expect(pulls).toEqual([
      {
        number: 7,
        createdAt: new Date("2026-11-20T10:00:00Z"),
        issueLabels: ["plan18-measure", "ready-for-agent"],
        reviews: [
          { state: "APPROVED", submittedAt: new Date("2026-11-25T09:00:00Z") },
        ],
      },
    ]);
  });

  it("reads a lane from the issue a pull request refs, never from the pull request's own labels", async () => {
    const onItself = {
      ...RAW,
      labels: [{ name: "plan18-measure" }],
    };
    const run = runnerWith([{ stdout: JSON.stringify([onItself]) }, {}], {
      12: ["ready-for-agent"],
    });
    const [pull] = await listed(contextOf(run));
    expect(pull?.issueLabels).toEqual(["ready-for-agent"]);
  });

  it("reads the labels of every issue a pull request refs through Refs, Closes or Fixes, each issue once", async () => {
    const refs = {
      ...RAW,
      body: "Refs #12 and Closes #13. Fixes #12.",
    };
    const run = runnerWith([{ stdout: JSON.stringify([refs]) }, {}], {
      12: ["plan18-measure"],
      13: ["plan18-write"],
    });
    const [pull] = await listed(contextOf(run));
    expect(viewed(run)).toEqual(["12", "13"]);
    expect(pull?.issueLabels).toEqual(["plan18-measure", "plan18-write"]);
  });

  it("reads no issue for a pull request whose body refs none", async () => {
    const bare = { ...RAW, body: "" };
    const run = runnerWith([{ stdout: JSON.stringify([bare]) }, {}]);
    const [pull] = await listed(contextOf(run));
    expect(viewed(run)).toEqual([]);
    expect(pull?.issueLabels).toEqual([]);
  });
});

describe("flow constraint pull requests: times and copies (#2167)", () => {
  it("takes a merge time as the close time when a pull request has no close time", async () => {
    const merged = {
      ...RAW,
      body: "",
      closedAt: "2026-11-27T12:00:00Z",
      mergedAt: "2026-11-27T12:00:00Z",
    };
    const run = runnerWith([{}, { stdout: JSON.stringify([merged]) }]);
    const [pull] = await listed(contextOf(run));
    expect(pull?.closedAt).toEqual(new Date("2026-11-27T12:00:00Z"));
  });

  it("leaves the close time out of an open pull request", async () => {
    const run = runnerWith([{ stdout: JSON.stringify([RAW]) }, {}], ISSUE_12);
    const [pull] = await listed(contextOf(run));
    expect(pull).not.toHaveProperty("closedAt");
  });

  it("lists a pull request that both listings return once, and reads its issue once", async () => {
    const run = runnerWith(
      [{ stdout: JSON.stringify([RAW]) }, { stdout: JSON.stringify([RAW]) }],
      ISSUE_12,
    );
    const pulls = await listed(contextOf(run));
    expect(pulls.map((pull) => pull.number)).toEqual([7]);
    expect(viewed(run)).toEqual(["12"]);
  });
});

describe("flow constraint pull requests: refusals (#2167)", () => {
  it("refuses with gh's own message and the login check when gh fails", async () => {
    const run = runnerWith([{ code: 1, stdout: "", stderr: "HTTP 502" }]);
    const result = await pullRequestsOf(contextOf(run), ASOF);
    expect(result).toEqual({
      error:
        "gh pr list failed: HTTP 502. Is gh installed and logged in (gh auth status)?",
    });
  });

  it("refuses output that is not JSON, naming the gh version", async () => {
    const run = runnerWith([{ stdout: "not json" }]);
    const result = await pullRequestsOf(contextOf(run), ASOF);
    expect(result).toEqual({
      error:
        "gh pr list did not print JSON; the gh version may have changed its output.",
    });
  });

  it("refuses an open listing at the limit, saying that --as-of does not reach it", async () => {
    const full = Array.from({ length: 1000 }, (_, index) => ({
      ...RAW,
      body: "",
      number: index + 1,
    }));
    const run = runnerWith([{ stdout: JSON.stringify(full) }]);
    const result = await pullRequestsOf(contextOf(run), ASOF);
    expect(result).toEqual({
      error:
        "gh pr list returned 1000 open pull requests, the most one listing returns, so the flow limits would miss some. The open listing ignores --as-of, so a later --as-of does not help: it needs paging or a narrower search.",
    });
  });

  it("refuses a closed listing at the limit, advising a later --as-of", async () => {
    const full = Array.from({ length: 1000 }, (_, index) => ({
      ...RAW,
      body: "",
      number: index + 1,
    }));
    const run = runnerWith([{}, { stdout: JSON.stringify(full) }]);
    const result = await pullRequestsOf(contextOf(run), ASOF);
    expect(result).toEqual({
      error:
        "gh pr list returned 1000 pull requests, the most one listing returns, so the flow limits would miss some. Rerun with a later --as-of.",
    });
  });

  it("refuses when gh cannot read a referenced issue, naming the issue and the line that names it", async () => {
    const run = runnerWith([{ stdout: JSON.stringify([RAW]) }, {}]);
    const result = await pullRequestsOf(contextOf(run), ASOF);
    expect(result).toEqual({
      error:
        "gh issue view #12 failed: Could not resolve to an Issue with the number of 12. Check gh auth status, or the Refs, Closes or Fixes line that names #12, then rerun.",
    });
  });

  it("refuses an issue read that is not JSON, naming the gh version", async () => {
    const run = runnerWith([{ stdout: JSON.stringify([RAW]) }, {}], {
      12: { stdout: "not json" },
    });
    const result = await pullRequestsOf(contextOf(run), ASOF);
    expect(result).toEqual({
      error:
        "gh issue view did not print JSON for #12; the gh version may have changed its output.",
    });
  });
});
