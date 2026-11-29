import { describe, expect, it } from "vitest";
import { run } from "../../src/cli/index.js";
import { testHarness, type FakeResponse } from "../../src/testing/index.js";

// `plan graph-check --measure` end to end: the real reader, graph, rules, measure, record, comparison and
// gate, over a fake gh that answers each GET. The --json record of one run is the --baseline file of the next.
const REPO = "repos/corekraft/kore";

const issue = (
  number: number,
  options: { state?: string; labels?: string[] } = {},
) => ({
  number,
  state: options.state ?? "open",
  labels: (options.labels ?? ["shape:impl"]).map((name) => ({ name })),
  body: "",
  assignees: [],
  created_at: "2026-11-01T00:00:00Z",
});

const pathOf = (args: readonly string[]) =>
  (args.at(-1) ?? "").split("?")[0] ?? "";

/** One fake gh answer per endpoint, then the repository lookup, then empty lists and a 404 for the rest. */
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

/** Feature 10, a contract, with sub-issues 11 (contract) then 12 (impl, blocked by 11): depth 2, two parallel items. */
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

/** Feature 10 whose sub-issues 11 and 12 block each other: a loop, so no critical path. */
function loopFeature(): Record<string, unknown> {
  return {
    [`${REPO}/issues/10`]: issue(10),
    [`${REPO}/issues/10/sub_issues`]: [issue(11), issue(12)],
    ...blockedBy(11, 12),
    ...blockedBy(12, 11),
  };
}

const MEASURE_TEXT = [
  "Trial measure for feature #10:",
  "  Chain depth: 2 tickets, #11 blocks #12.",
  "  Parallel items (open, unblocked, unassigned contracts and implementations): 2 (#10, #11)",
  "  Live gates on the critical path (live-proof and owner-action tickets): 0",
].join("\n");

describe("plan graph-check --measure on a feature, with the real rules and record", () => {
  it("prints the measure after a clean report, and exits 0", async () => {
    const h = testHarness({ responses: ghAnswers(cleanFeature()) });
    expect(await run(["plan", "graph-check", "10", "--measure"], h.deps)).toBe(
      0,
    );
    expect(h.out()).toContain(MEASURE_TEXT);
  });

  it("names a loop as no depth, and exits 1 on the cycle it reports", async () => {
    const h = testHarness({ responses: ghAnswers(loopFeature()) });
    expect(await run(["plan", "graph-check", "10", "--measure"], h.deps)).toBe(
      1,
    );
    expect(h.out()).toContain(
      "  Chain depth: none, because no ticket is open or the open tickets hold a loop (see the cycles).",
    );
  });
});

describe("plan graph-check --measure and the --baseline record it reads", () => {
  it("reads back the --json record of one run as the --baseline of the next, and gates the new numbers", async () => {
    const first = testHarness({ responses: ghAnswers(cleanFeature()) });
    expect(
      await run(
        ["plan", "graph-check", "10", "--measure", "--json"],
        first.deps,
      ),
    ).toBe(0);
    const second = testHarness({
      responses: ghAnswers(cleanFeature()),
      files: { "/work/tree/before.json": first.out() },
    });
    expect(
      await run(
        ["plan", "graph-check", "10", "--measure", "--baseline", "before.json"],
        second.deps,
      ),
    ).toBe(0);
    expect(second.out()).toContain(
      [
        "Against baseline before.json:",
        "  Chain depth: 2 to 2 (+0).",
        "  Parallel items: 2 to 2 (+0).",
        "  Live gates: 0 to 0 (+0).",
        "Gate (two of three targets needed): passed, 2 of 3 met.",
      ].join("\n"),
    );
  });

  it("names a baseline it cannot read, with its path", async () => {
    const h = testHarness({ responses: ghAnswers(cleanFeature()) });
    expect(
      await run(
        [
          "plan",
          "graph-check",
          "10",
          "--measure",
          "--baseline",
          "missing.json",
        ],
        h.deps,
      ),
    ).toBe(1);
    expect(h.err()).toContain(
      "Cannot read the baseline record /work/tree/missing.json",
    );
  });

  it("refuses a baseline that holds no --measure record, and names the command that writes one", async () => {
    const h = testHarness({
      responses: ghAnswers(cleanFeature()),
      files: { "/work/tree/before.json": '{"feature": 10}' },
    });
    expect(
      await run(
        ["plan", "graph-check", "10", "--measure", "--baseline", "before.json"],
        h.deps,
      ),
    ).toBe(1);
    expect(h.err()).toContain(
      "The baseline file is not a graph-check --measure record. Write one with plan graph-check <feature> --measure --json",
    );
  });
});
