import { describe, expect, it } from "vitest";
import { testHarness } from "../src/testing/index.js";
import { run } from "../src/cli/index.js";

const DOC = "docs/domains/knowledge/CAPABILITIES.md";
const MERGE = "a".repeat(40);
const REVERT = "b".repeat(40);
const ASOF = "2026-12-10T00:00:00.000Z";
const SUPERSEDING =
  "superseding decisions: a default that a later decision supersedes is not counted as reverted, since the supersedes link is not read until #2777";

const DOCUMENT = [
  "---",
  "status: current",
  "summary: The knowledge domain's capabilities.",
  "last-verified: 2026-12-01",
  `capabilities: ${JSON.stringify([
    {
      id: "kb-check",
      title: "Knowledge health check",
      status: "built",
      flag: "kb.health",
      products: ["kore-local"],
      items: [2278, 2343, 2402],
      environments: {},
    },
  ])}`,
  "---",
  "",
].join("\n");

const DECIDED_BY_DOCUMENT = DOCUMENT.replace(
  '"items":',
  '"decided-by":[193],"items":',
);

const LEDGER = `${JSON.stringify({
  schema: 1,
  id: `github:main.revert:${REVERT}`,
  source: "github",
  kind: "main.revert",
  occurredAt: "2026-12-03T09:00:00.000Z",
  recordedAt: "2026-12-03T09:00:00.000Z",
})}\n`;

const gh = (endpoint: string) => (command: string, args: readonly string[]) =>
  command === "gh" && args.join(" ") === `api --method GET ${endpoint}`;

const responses = [
  {
    match: (command: string, args: readonly string[]) =>
      command === "git" && args.join(" ") === "ls-files -z",
    result: { stdout: `${DOC}\0` },
  },
  {
    match: (command: string, args: readonly string[]) =>
      command === "gh" && args.join(" ") === "repo view --json nameWithOwner",
    result: { stdout: JSON.stringify({ nameWithOwner: "corekraft/kore" }) },
  },
  {
    match: (command: string, args: readonly string[]) =>
      command === "gh" && args[0] === "api" && args[1] === "graphql",
    result: {
      stdout: JSON.stringify({
        data: {
          repository: {
            i0: {
              __typename: "PullRequest",
              state: "MERGED",
              mergedAt: "2026-12-01T10:00:00Z",
              mergeCommit: { oid: MERGE },
              labels: { totalCount: 1, nodes: [{ name: "shape:impl" }] },
            },
            i1: {
              __typename: "Issue",
              state: "CLOSED",
              closedAt: "2026-12-02T10:00:00Z",
              labels: { totalCount: 1, nodes: [{ name: "shape:decision" }] },
            },
            i2: {
              __typename: "Issue",
              state: "OPEN",
              closedAt: null,
              labels: {
                totalCount: 1,
                nodes: [{ name: "shape:live-proof" }],
              },
            },
          },
        },
      }),
    },
  },
  {
    match: gh(`repos/corekraft/kore/commits/${REVERT}`),
    result: {
      stdout: JSON.stringify({
        commit: {
          message: `Revert "a change"\n\nThis reverts commit ${MERGE}.`,
        },
      }),
    },
  },
  {
    match: (command: string, args: readonly string[]) =>
      command === "gh" && args[0] === "pr" && args[1] === "list",
    result: { stdout: "[]" },
  },
  {
    match: (command: string, args: readonly string[]) =>
      command === "gh" &&
      args
        .join(" ")
        .startsWith("api --method GET repos/corekraft/kore/commits?"),
    result: { stdout: "[]" },
  },
  {
    match: (command: string, args: readonly string[]) =>
      command === "gh" && args[0] === "issue" && args[1] === "list",
    result: { stdout: "[]" },
  },
];

function harnessWithLadderFiles(document = DOCUMENT) {
  const h = testHarness({
    responses,
    files: { "/repo/ledger.jsonl": LEDGER, [`/repo/${DOC}`]: document },
  });
  h.deps.clock = {
    now: () => new Date(ASOF),
    sleep: () => Promise.resolve(),
  };
  return h;
}

describe("harness flow ladder through command dispatch", () => {
  it("prints each capability's rung, its climbs and falls, and its mismatch, from GitHub and the ledger", async () => {
    const h = harnessWithLadderFiles();

    expect(
      await run(
        ["flow", "ladder", "--json", "--ledger", "/repo/ledger.jsonl"],
        h.deps,
      ),
    ).toBe(0);

    const printed = JSON.parse(h.out());
    expect(h.err()).toBe("");
    expect(printed.capabilities).toEqual([
      {
        id: "kb-check",
        domain: "knowledge",
        file: DOC,
        status: "built",
        rung: "decided",
        mismatch: true,
        products: ["kore-local"],
      },
    ]);
    expect(printed.climbs).toEqual({
      overall: { climbs: 3, falls: 2 },
      byProduct: { "kore-local": { climbs: 3, falls: 2 } },
      weeks: [
        {
          week: "2026-11-30",
          overall: { climbs: 3, falls: 2 },
          byProduct: { "kore-local": { climbs: 3, falls: 2 } },
        },
      ],
    });
    expect(printed.mismatches.map((c: { id: string }) => c.id)).toEqual([
      "kb-check",
    ]);
    expect(printed.problems).toEqual([
      {
        capability: "kb-check",
        item: 2402,
        message:
          "#2402 has no role: its issue or pull request has no shape:decision, shape:contract or shape:impl label, so it counts toward no rung",
      },
    ]);
    expect(printed.defaultShare).toEqual({
      defaulted: 0,
      answered: 0,
      wouldDefault: 0,
      reverted: 0,
      defaultShare: null,
      weeks: [],
    });
    expect(printed.notMeasured).toContain(SUPERSEDING);
  });

  it("prints the same figures as text, with climbs and falls never netted", async () => {
    const h = harnessWithLadderFiles();

    expect(
      await run(["flow", "ladder", "--ledger", "/repo/ledger.jsonl"], h.deps),
    ).toBe(0);

    expect(h.out()).toContain(
      "Climbs and falls, never netted: climbs 3, falls 2\n",
    );
    expect(h.out()).toContain(
      "  kb-check (knowledge): rung decided, status built, MISMATCH\n",
    );
    expect(h.out()).toContain("  no default is recorded yet\n");
    expect(h.out()).toContain(`  ${SUPERSEDING}\n`);
  });
});

describe("harness flow ladder with a decided-by capability", () => {
  it("keeps a decided-by capability on the ladder when the tree it reads holds no ADR", async () => {
    const h = harnessWithLadderFiles(DECIDED_BY_DOCUMENT);

    expect(
      await run(
        ["flow", "ladder", "--json", "--ledger", "/repo/ledger.jsonl"],
        h.deps,
      ),
    ).toBe(0);

    const printed = JSON.parse(h.out());
    expect(
      printed.capabilities.map((c: { id: string; rung: string }) => [
        c.id,
        c.rung,
      ]),
    ).toEqual([["kb-check", "decided"]]);
    expect(JSON.stringify(printed.problems)).not.toContain("decided-by");
  });
});
