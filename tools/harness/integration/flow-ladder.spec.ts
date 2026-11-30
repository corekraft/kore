// `harness flow ladder` through command dispatch, with the fake runner answering GitHub and git: a capability whose implementation merges, whose decision closes, and whose implementation a revert on main undoes (ADR 0098 keeps the unit specs apart; this one runs the real domains together).
import { describe, expect, it } from "vitest";
import { testHarness } from "../src/testing/index.js";
import { run } from "../src/cli/index.js";

const DOC = "docs/domains/knowledge/CAPABILITIES.md";
const MERGE = "a".repeat(40);
const REVERT = "b".repeat(40);
const ASOF = "2026-12-10T00:00:00.000Z";
const FLAG_OFF =
  "falls from a flag turned off: the ledger has no flag-off event, so a flag turned off by hand is not counted as a fall";
const REVERTS =
  "reverts that landed before 2026-11-08: main's commits are read from then, so a revert of a two-way door before it is not counted";

/** A capability read from CAPABILITIES.md: one implementation, one decision, and an item with no role. */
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

/** The same capability, decided by ADR 193, which the tree the ladder reads does not hold. */
const DECIDED_BY_DOCUMENT = DOCUMENT.replace(
  '"items":',
  '"decided-by":[193],"items":',
);

/** The ledger: one revert on main, which the ladder reads by its id's commit. */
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

/** The GitHub answers: 2278 merged on 1 December, 2343 closed on 2 December, 2402 an open live proof, and the revert's commit. */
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
    match: gh("repos/corekraft/kore/issues/2278"),
    result: {
      stdout: JSON.stringify({
        state: "closed",
        closed_at: "2026-12-01T10:00:00Z",
        labels: [{ name: "shape:impl" }],
        pull_request: {},
      }),
    },
  },
  {
    match: gh("repos/corekraft/kore/pulls/2278"),
    result: {
      stdout: JSON.stringify({
        merged_at: "2026-12-01T10:00:00Z",
        merge_commit_sha: MERGE,
      }),
    },
  },
  {
    match: gh("repos/corekraft/kore/issues/2343"),
    result: {
      stdout: JSON.stringify({
        state: "closed",
        closed_at: "2026-12-02T10:00:00Z",
        labels: [{ name: "shape:decision" }],
      }),
    },
  },
  {
    match: gh("repos/corekraft/kore/issues/2402"),
    result: {
      stdout: JSON.stringify({
        state: "open",
        labels: [{ name: "shape:live-proof" }],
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
  // The two-way door share reads the merged listing and main's commits too. Neither holds a change the assertions below read, so both are empty.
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
  // The default share lists the closed shape:decision issues. None is closed by default here, so the list is empty.
  {
    match: (command: string, args: readonly string[]) =>
      command === "gh" && args[0] === "issue" && args[1] === "list",
    result: { stdout: "[]" },
  },
];

/** The harness with the documents, the ledger and a clock after every event, so the ladder reads them as of ASOF. */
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
    expect(printed.notMeasured).toEqual([FLAG_OFF, REVERTS]);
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
