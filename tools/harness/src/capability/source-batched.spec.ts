import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { batchedIssues } from "./source.js";

vi.mock("../flag/index.js", () => ({}));
vi.mock("../idea/index.js", () => ({}));

const ROOT = "/repo";

const TWO_ITEMS = JSON.stringify({
  data: {
    repository: {
      item0: {
        state: "CLOSED",
        stateReason: "COMPLETED",
        labels: { nodes: [{ name: "shape:impl" }] },
        closedByPullRequestsReferences: {
          nodes: [{ number: 2300, mergedAt: "2026-11-28T10:00:00Z" }],
        },
      },
      item1: {
        state: "OPEN",
        stateReason: null,
        labels: { nodes: [] },
        closedByPullRequestsReferences: {
          nodes: [{ number: 2301, mergedAt: null }],
        },
      },
    },
  },
});

class FakeRunner implements Runner {
  readonly calls: Array<{ command: string; args: readonly string[] }> = [];
  private readonly answer: RunResult;

  constructor(answer: Partial<RunResult>) {
    this.answer = {
      code: answer.code ?? 0,
      stdout: answer.stdout ?? "",
      stderr: answer.stderr ?? "",
    };
  }

  run(command: string, args: readonly string[]): Promise<RunResult> {
    this.calls.push({ command, args });
    return Promise.resolve(this.answer);
  }
}

function answering(answer: Partial<RunResult>): FakeRunner {
  return new FakeRunner(answer);
}

describe("batchedIssues", () => {
  it("reads each item's state, reason, labels and closing pull requests from one answer", async () => {
    const records = await batchedIssues(
      answering({ stdout: TWO_ITEMS }),
      ROOT,
      [2278, 2279],
    );
    expect(records).toEqual(
      new Map([
        [
          2278,
          {
            closed: true,
            completed: true,
            labels: ["shape:impl"],
            pullRequests: [{ number: 2300, merged: true }],
          },
        ],
        [
          2279,
          {
            closed: false,
            completed: false,
            labels: [],
            pullRequests: [{ number: 2301, merged: false }],
          },
        ],
      ]),
    );
  });

  it("asks gh for every item in one graphql query, naming the repository from the checkout", async () => {
    const runner = answering({ stdout: TWO_ITEMS });
    await batchedIssues(runner, ROOT, [2278, 2279]);
    expect(runner.calls).toHaveLength(1);
    expect(runner.calls[0]?.command).toBe("gh");
    expect(runner.calls[0]?.args).toEqual(
      expect.arrayContaining([
        "api",
        "graphql",
        "owner={owner}",
        "name={repo}",
      ]),
    );
    const query = runner.calls[0]?.args.join(" ") ?? "";
    expect(query).toContain("issue(number: 2278)");
    expect(query).toContain("issue(number: 2279)");
  });
});

describe("batchedIssues, for reopened and unnamed items", () => {
  it("never reads a reopened item as closed, even when a pull request that merged closed it earlier", async () => {
    const records = await batchedIssues(
      answering({
        stdout: JSON.stringify({
          data: {
            repository: {
              item0: {
                state: "OPEN",
                stateReason: "REOPENED",
                labels: { nodes: [] },
                closedByPullRequestsReferences: {
                  nodes: [{ number: 2300, mergedAt: "2026-11-28T10:00:00Z" }],
                },
              },
            },
          },
        }),
      }),
      ROOT,
      [2278],
    );
    expect(records.get(2278)).toEqual({
      closed: false,
      completed: false,
      labels: [],
      pullRequests: [{ number: 2300, merged: true }],
    });
  });

  it("makes no query when no capability names an item", async () => {
    const runner = answering({});
    expect(await batchedIssues(runner, ROOT, [])).toEqual(new Map());
    expect(runner.calls).toEqual([]);
  });
});

describe("batchedIssues, when GitHub cannot answer", () => {
  it("names the batched query and gh's own error when it fails, and never guesses a state", async () => {
    await expect(
      batchedIssues(answering({ code: 1, stderr: "not found" }), ROOT, [2278]),
    ).rejects.toThrow(
      "gh api graphql for the capability items failed: not found",
    );
  });

  it("names the fix when gh fails with no token: GH_TOKEN in CI, or gh auth login on a laptop", async () => {
    await expect(
      batchedIssues(answering({ code: 1, stderr: "HTTP 401" }), ROOT, [2278]),
    ).rejects.toThrow(
      "gh api graphql for the capability items failed: HTTP 401. Set GH_TOKEN to the workflow token in CI, or run gh auth login, then rerun.",
    );
  });
});

describe("batchedIssues, when GitHub refuses the query", () => {
  it("names GitHub's error and a fix that matches it, not the token fix, when the query hits a limit", async () => {
    await expect(
      batchedIssues(
        answering({
          code: 1,
          stdout: JSON.stringify({
            errors: [
              { type: "RATE_LIMITED", message: "API rate limit exceeded" },
            ],
          }),
        }),
        ROOT,
        [2278],
      ),
    ).rejects.toThrow(
      "gh api graphql for the capability items was refused: API rate limit exceeded. A rate limit or query limit clears on its own, so wait and rerun. For any other message, check gh auth status, then rerun.",
    );
  });

  it("names the wait fix, not the token fix, when gh reports a secondary rate limit with no GraphQL errors", async () => {
    await expect(
      batchedIssues(
        answering({
          code: 1,
          stderr: "HTTP 403: You have exceeded a secondary rate limit",
        }),
        ROOT,
        [2278],
      ),
    ).rejects.toThrow(
      "gh api graphql for the capability items was refused: HTTP 403: You have exceeded a secondary rate limit. A rate limit or query limit clears on its own, so wait and rerun. For any other message, check gh auth status, then rerun.",
    );
  });

  it("names the wait fix when gh reports HTTP 429 without the words rate limit", async () => {
    await expect(
      batchedIssues(
        answering({ code: 1, stderr: "HTTP 429: Too Many Requests" }),
        ROOT,
        [2278],
      ),
    ).rejects.toThrow(
      "gh api graphql for the capability items was refused: HTTP 429: Too Many Requests. A rate limit or query limit clears on its own, so wait and rerun. For any other message, check gh auth status, then rerun.",
    );
  });

  it("names the token fix, not the wait fix, when gh reports HTTP 409", async () => {
    await expect(
      batchedIssues(
        answering({ code: 1, stderr: "HTTP 409: Conflict" }),
        ROOT,
        [2278],
      ),
    ).rejects.toThrow(
      "gh api graphql for the capability items failed: HTTP 409: Conflict. Set GH_TOKEN to the workflow token in CI, or run gh auth login, then rerun.",
    );
  });
});

describe("batchedIssues, when the answer cannot be read", () => {
  it("names the issue whose answer is missing, so the reader knows which one to check", async () => {
    await expect(
      batchedIssues(
        answering({
          stdout: JSON.stringify({ data: { repository: { item0: null } } }),
        }),
        ROOT,
        [2278],
      ),
    ).rejects.toThrow(
      "gh api graphql for the capability items could not read the item for issue 2278: GitHub returned no answer for it. Check that issue 2278 is an issue of this repository, then rerun.",
    );
  });

  it("names the item GitHub could not read, so the reader knows what to check", async () => {
    await expect(
      batchedIssues(
        answering({
          code: 1,
          stdout: JSON.stringify({
            data: { repository: { item0: null } },
            errors: [
              {
                type: "NOT_FOUND",
                message:
                  "Could not resolve to an Issue with the number of 9999.",
              },
            ],
          }),
        }),
        ROOT,
        [9999],
      ),
    ).rejects.toThrow(
      "gh api graphql for the capability items could not read every item: Could not resolve to an Issue with the number of 9999. Check that each capability item is an issue of this repository, then rerun.",
    );
  });

  it("names the version check when gh prints no JSON, so the reader knows the next step", async () => {
    await expect(
      batchedIssues(answering({ stdout: "not json" }), ROOT, [2278]),
    ).rejects.toThrow(
      "gh api graphql for the capability items did not print JSON. Check gh --version for a release that changed its output, check gh auth status, then rerun.",
    );
  });
});
