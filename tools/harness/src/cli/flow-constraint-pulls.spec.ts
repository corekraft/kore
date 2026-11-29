import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { pullRequestsOf } from "./flow-constraint-pulls.js";

// The runner is the one side effect this reader has, so it is the fake; nothing else here is stubbed.
const ASOF = new Date("2026-11-29T00:00:00Z");

/** A runner whose gh call answers with the given result, one listing per call in order. */
function runnerWith(
  ...results: { code?: number; stdout?: string; stderr?: string }[]
) {
  const run = vi.fn<Runner["run"]>();
  for (const result of results) {
    run.mockResolvedValueOnce({
      code: result.code ?? 0,
      stdout: result.stdout ?? "[]",
      stderr: result.stderr ?? "",
    });
  }
  return run;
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

/** One pull request as gh prints it. */
const RAW = {
  number: 7,
  createdAt: "2026-11-20T10:00:00Z",
  closedAt: null,
  mergedAt: null,
  labels: [{ name: "plan18-measure" }, { name: "ready-for-agent" }],
  reviews: [
    { state: "APPROVED", submittedAt: "2026-11-25T09:00:00Z" },
    { state: "PENDING", submittedAt: null },
  ],
};

describe("flow constraint pull requests: what it reads (#2167)", () => {
  it("lists the open pull requests, then those closed since the day before as-of, through gh", async () => {
    const run = runnerWith({}, {});
    await pullRequestsOf(contextOf(run), ASOF);
    expect(run).toHaveBeenNthCalledWith(1, "gh", [
      "pr",
      "list",
      "--repo",
      "corekraft/kore",
      "--limit",
      "1000",
      "--json",
      "number,createdAt,closedAt,mergedAt,labels,reviews",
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
      "number,createdAt,closedAt,mergedAt,labels,reviews",
      "--state",
      "closed",
      "--search",
      "closed:>=2026-11-28",
    ]);
  });

  it("writes nothing: it only lists", async () => {
    const run = runnerWith({}, {});
    await pullRequestsOf(contextOf(run), ASOF);
    expect(run.mock.calls.map(([command]) => command)).toEqual(["gh", "gh"]);
    for (const [, args] of run.mock.calls) {
      expect(args).toContain("list");
      expect(args).not.toContain("create");
      expect(args).not.toContain("merge");
    }
  });
});

describe("flow constraint pull requests: what each one carries (#2167)", () => {
  it("gives each pull request its number, its creation, its labels and its submitted reviews", async () => {
    const run = runnerWith({ stdout: JSON.stringify([RAW]) }, {});
    const pulls = await listed(contextOf(run));
    expect(pulls).toEqual([
      {
        number: 7,
        createdAt: new Date("2026-11-20T10:00:00Z"),
        labels: ["plan18-measure", "ready-for-agent"],
        reviews: [
          { state: "APPROVED", submittedAt: new Date("2026-11-25T09:00:00Z") },
        ],
      },
    ]);
  });

  it("takes a merge time as the close time when a pull request has no close time", async () => {
    const merged = {
      ...RAW,
      closedAt: "2026-11-27T12:00:00Z",
      mergedAt: "2026-11-27T12:00:00Z",
    };
    const run = runnerWith({}, { stdout: JSON.stringify([merged]) });
    const [pull] = await listed(contextOf(run));
    expect(pull?.closedAt).toEqual(new Date("2026-11-27T12:00:00Z"));
  });

  it("leaves the close time out of an open pull request", async () => {
    const run = runnerWith({ stdout: JSON.stringify([RAW]) }, {});
    const [pull] = await listed(contextOf(run));
    expect(pull).not.toHaveProperty("closedAt");
  });

  it("lists a pull request that both listings return once", async () => {
    const run = runnerWith(
      { stdout: JSON.stringify([RAW]) },
      { stdout: JSON.stringify([RAW]) },
    );
    const pulls = await listed(contextOf(run));
    expect(pulls.map((pull) => pull.number)).toEqual([7]);
  });
});

describe("flow constraint pull requests: refusals (#2167)", () => {
  it("refuses with gh's own message and the login check when gh fails", async () => {
    const run = runnerWith({ code: 1, stdout: "", stderr: "HTTP 502" });
    const result = await pullRequestsOf(contextOf(run), ASOF);
    expect(result).toEqual({
      error:
        "gh pr list failed: HTTP 502. Is gh installed and logged in (gh auth status)?",
    });
  });

  it("refuses output that is not JSON, naming the gh version", async () => {
    const run = runnerWith({ stdout: "not json" });
    const result = await pullRequestsOf(contextOf(run), ASOF);
    expect(result).toEqual({
      error:
        "gh pr list did not print JSON; the gh version may have changed its output.",
    });
  });

  it("refuses a listing at the limit, since some pull requests would be missing", async () => {
    const full = Array.from({ length: 1000 }, (_, index) => ({
      ...RAW,
      number: index + 1,
    }));
    const run = runnerWith({ stdout: JSON.stringify(full) });
    const result = await pullRequestsOf(contextOf(run), ASOF);
    expect(result).toEqual({
      error:
        "gh pr list returned 1000 pull requests, the most one listing returns, so the flow limits would miss some. Rerun with a later --as-of.",
    });
  });
});
