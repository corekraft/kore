import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { testHarness, type FakeResponse } from "../../src/testing/index.js";

// `plan graph-check` with the real graph reader, the real rules, decide's real brief parser and the
// real draft reader, over a fake gh that answers each GET. Nothing here reaches GitHub.
const REPO = "repos/corekraft/kore";

const issue = (
  number: number,
  options: { state?: string; labels?: string[]; body?: string } = {},
) => ({
  number,
  state: options.state ?? "open",
  labels: (options.labels ?? ["shape:impl"]).map((name) => ({ name })),
  body: options.body ?? "",
  assignees: [],
  created_at: "2026-11-01T00:00:00Z",
});

const pathOf = (args: readonly string[]) =>
  (args.at(-1) ?? "").split("?")[0] ?? "";

/**
 * One fake gh answer per endpoint, then the repository lookup, then empty lists for any sub-issues or
 * blocked-by link not named, then a 404 for any other issue, as gh answers it.
 */
function ghAnswers(endpoints: Record<string, unknown>): FakeResponse[] {
  const named = Object.entries(endpoints).map(
    ([path, value]): FakeResponse => ({
      match: (command, args) => command === "gh" && pathOf(args) === path,
      result: { stdout: JSON.stringify(value) },
    }),
  );
  return [
    {
      match: (command, args) => command === "gh" && args[0] === "repo",
      result: { stdout: '{"nameWithOwner":"corekraft/kore"}' },
    },
    ...named,
    {
      match: (command, args) =>
        command === "gh" &&
        /\/(sub_issues|blocked_by)$/.test(pathOf(args)) &&
        !(pathOf(args) in endpoints),
      result: { stdout: "[]" },
    },
    {
      match: (command, args) =>
        command === "gh" && !(pathOf(args) in endpoints),
      result: { code: 1, stderr: "gh: HTTP 404: Not Found" },
    },
  ];
}

const blockedBy = (number: number, ...by: number[]) => ({
  [`${REPO}/issues/${number}/dependencies/blocked_by`]: by.map((n) => ({
    number: n,
  })),
});

/** Feature 10 with sub-issues 11 then 12, where 12 is blocked by 11: a clean chain of depth 2. */
function cleanFeature(): Record<string, unknown> {
  return {
    [`${REPO}/issues/10`]: issue(10, { labels: ["shape:contract"] }),
    [`${REPO}/issues/10/sub_issues`]: [
      issue(11, { labels: ["shape:contract"] }),
      issue(12),
    ],
    ...blockedBy(12, 11),
  };
}

const CLEAN_TEXT =
  "Critical path: 2 tickets deep: #11 blocks #12; proof tail 0 links.\nNo findings.\n";

describe("plan graph-check on a feature, with the real rules", () => {
  it("exits 0 and prints the critical path on a clean feature", async () => {
    const h = testHarness({ responses: ghAnswers(cleanFeature()) });
    expect(await run(["plan", "graph-check", "10"], h.deps)).toBe(0);
    expect(h.out()).toBe(CLEAN_TEXT);
  });

  it("prints the structured report under --json on a clean feature", async () => {
    const h = testHarness({ responses: ghAnswers(cleanFeature()) });
    expect(await run(["plan", "graph-check", "10", "--json"], h.deps)).toBe(0);
    expect(JSON.parse(h.out())).toEqual({
      feature: 10,
      criticalPath: { depth: 2, tickets: [11, 12], proofTail: 0 },
      cycles: [],
      findings: [],
    });
  });

  it("exits 1 and names a ticket with no shape, with the fix that adds one", async () => {
    const endpoints = cleanFeature();
    endpoints[`${REPO}/issues/10/sub_issues`] = [
      issue(11, { labels: ["shape:contract"] }),
      issue(12),
      issue(13, { labels: [] }),
    ];
    const h = testHarness({ responses: ghAnswers(endpoints) });
    expect(await run(["plan", "graph-check", "10"], h.deps)).toBe(1);
    expect(h.out()).toContain("shape #13: #13 has no shape");
    expect(h.out()).toContain(
      "\n  Add one shape label to #13: shape:decision, shape:contract, shape:impl",
    );
  });

  it("reports a loop as a cycle with no critical path, and exits 1", async () => {
    const endpoints = { ...cleanFeature(), ...blockedBy(11, 12) };
    const h = testHarness({ responses: ghAnswers(endpoints) });
    expect(await run(["plan", "graph-check", "10", "--json"], h.deps)).toBe(1);
    const report = JSON.parse(h.out()) as {
      criticalPath: unknown;
      cycles: { rule: string; issue: number }[];
    };
    expect(report.criticalPath).toBeNull();
    expect(report.cycles).toEqual([
      expect.objectContaining({ rule: "cycle", issue: 11 }),
    ]);
  });

  it("checks a decision's brief with decide's parser, failing on a body with no brief", async () => {
    const endpoints = cleanFeature();
    endpoints[`${REPO}/issues/10/sub_issues`] = [
      issue(11, { labels: ["shape:decision"], body: "no brief here" }),
    ];
    const h = testHarness({ responses: ghAnswers(endpoints) });
    expect(await run(["plan", "graph-check", "10"], h.deps)).toBe(1);
    expect(h.out()).toContain("decision #11");
    expect(h.out()).toContain("without a usable brief");
  });
});

describe("plan graph-check on a feature: what it reads", () => {
  it("makes only GET calls and the repository lookup, never a write", async () => {
    const h = testHarness({ responses: ghAnswers(cleanFeature()) });
    await run(["plan", "graph-check", "10"], h.deps);
    expect(h.runner.calls.every((call) => call.command === "gh")).toBe(true);
    const methods = h.runner.calls
      .filter((call) => call.args.includes("--method"))
      .map((call) => call.args[call.args.indexOf("--method") + 1]);
    expect(methods.length).toBeGreaterThan(0);
    expect(methods.every((method) => method === "GET")).toBe(true);
  });

  it("exits 1 and names a feature GitHub cannot find", async () => {
    const h = testHarness({ responses: ghAnswers({}) });
    expect(await run(["plan", "graph-check", "10"], h.deps)).toBe(1);
    expect(h.err()).toContain(
      "Issue #10 was not found in corekraft/kore. Check the issue number",
    );
  });
});

describe("plan graph-check on a draft, with the real rules", () => {
  it("checks a clean draft with no GitHub call, reading it from the working directory", async () => {
    const draft = JSON.stringify({
      nodes: [
        { number: 1, state: "open", labels: ["shape:contract"] },
        { number: 2, state: "open", labels: ["shape:impl"], blockedBy: [1] },
      ],
    });
    const h = testHarness({ files: { "/work/tree/draft.json": draft } });
    expect(
      await run(["plan", "graph-check", "--from", "draft.json"], h.deps),
    ).toBe(0);
    expect(h.out()).toContain("Critical path: 2 tickets deep: #1 blocks #2");
    expect(h.runner.calls).toEqual([]);
  });

  it("reports a draft's findings with exit 1, and its feature as null under --json", async () => {
    const draft = JSON.stringify({ nodes: [{ number: 5, state: "open" }] });
    const h = testHarness({ files: { "/work/tree/draft.json": draft } });
    expect(
      await run(
        ["plan", "graph-check", "--from", "draft.json", "--json"],
        h.deps,
      ),
    ).toBe(1);
    const report = JSON.parse(h.out()) as {
      feature: unknown;
      findings: { rule: string; issue: number }[];
    };
    expect(report.feature).toBeNull();
    expect(report.findings).toEqual([
      expect.objectContaining({ rule: "shape", issue: 5 }),
    ]);
  });

  it("exits 1 and names the issue to add when a draft is blocked by one it does not list", async () => {
    const draft = JSON.stringify({
      nodes: [
        { number: 2, state: "open", labels: ["shape:impl"], blockedBy: [9] },
      ],
    });
    const h = testHarness({ files: { "/work/tree/draft.json": draft } });
    expect(
      await run(["plan", "graph-check", "--from", "draft.json"], h.deps),
    ).toBe(1);
    expect(h.err()).toContain(
      "#2 is blocked by #9, which is not in the issue list",
    );
  });

  it("exits 1 when a feature and --from are both given", async () => {
    const h = testHarness();
    expect(
      await run(["plan", "graph-check", "10", "--from", "draft.json"], h.deps),
    ).toBe(1);
    expect(h.err()).toContain("not both");
  });
});
