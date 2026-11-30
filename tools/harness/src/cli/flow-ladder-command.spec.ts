// The flow ladder command: it reads the ladder and prints the report as text or as --json, the same figures both ways. The reads and the report are mocked (ADR 0098); the command's own printing and its flags are what these specs test.
import { beforeEach, expect, it, vi } from "vitest";
import {
  ladderReport,
  twoWayDoorShare,
  type LadderReport,
  type TwoWayDoorShare,
} from "../flow/index.js";
import { contextWith } from "./command-support.js";
import { ladder } from "./flow-ladder-command.js";
import { readLadder } from "./flow-ladder-facts.js";
import { readTwoWayDoors } from "./flow-ladder-two-way.js";

// STARTING_POSITION is a constant, so it stays real here; the report and the reads are mocked.
vi.mock("../flow/index.js", () => ({
  ladderReport: vi.fn(),
  twoWayDoorShare: vi.fn(),
  STARTING_POSITION: new Date("2026-11-28T23:59:59.999Z"),
}));
vi.mock("./flow-ladder-facts.js", () => ({ readLadder: vi.fn() }));
vi.mock("./flow-ladder-default-share.js", () => ({
  readDefaultShare: vi.fn(async () => ({
    share: { weeks: [] },
    supersedes: false,
  })),
  defaultShareLines: vi.fn(() => []),
}));
vi.mock("./flow-ladder-two-way.js", () => ({
  readTwoWayDoors: vi.fn(),
  REVERTS_FROM: "2026-11-08",
}));
vi.mock("./flow-ladder-two-way-print.js", () => ({
  twoWayLines: () => ["two-way lines"],
}));

const ASOF = "2026-12-10T00:00:00.000Z";
const FILE = "docs/domains/knowledge/CAPABILITIES.md";
const NOT_MEASURED = [
  "falls from a flag turned off: the ledger has no flag-off event, so a flag turned off by hand is not counted as a fall",
  "reverts that landed before 2026-11-08: main's commits are read from then, so a revert of a two-way door before it is not counted",
  "superseding decisions: a default that a later decision supersedes is not counted as reverted, since the supersedes link is not read until #2777",
];
const PROBLEM =
  "#2343 has no role: its issue or pull request has no shape:decision, shape:contract or shape:impl label, so it counts toward no rung";

/** The report the ladder computes: one capability that matches its rung, a week in which it climbed three and fell one, and an item with no role. */
const REPORT: LadderReport = {
  falls: [],
  capabilities: [
    {
      id: "kb-check",
      domain: "knowledge",
      file: FILE,
      status: "built",
      rung: "built",
      mismatch: false,
      products: ["kore-local"],
    },
  ],
  climbs: {
    overall: { climbs: 3, falls: 1 },
    byProduct: { "kore-local": { climbs: 3, falls: 1 } },
    weeks: [
      {
        week: "2026-11-30",
        overall: { climbs: 3, falls: 1 },
        byProduct: { "kore-local": { climbs: 3, falls: 1 } },
      },
    ],
  },
  problems: [{ capability: "kb-check", item: 2343, message: PROBLEM }],
  firstLive: {
    product: "ship-an-app",
    from: "2026-11-29T00:17:34.000Z",
    live: false,
    days: 12,
    capability: null,
    liveAt: null,
  },
};

/** The two-way door share the figures give the command; its text is printed by flow-ladder-two-way-print. */
const SHARE = { revertsFrom: "2026-11-08" } as TwoWayDoorShare;

/** What the reads return: nothing listed, unless a spec names it. */
const READ = {
  capabilities: [],
  problems: [],
  items: new Map(),
  reverts: [],
  reopens: [],
  closes: new Map(),
  adrs: new Map(),
  proofs: new Map(),
  activations: new Map(),
  skipped: 0,
};

/** The command's context, with its output captured and its file system's writes spied on. */
function contextOf(json = false) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const writeFile = vi.fn();
  const context = contextWith(
    {
      clock: { now: () => new Date(ASOF) },
      fs: { writeFile },
      stdout,
      stderr,
    },
    {},
    json,
  );
  return { context, stdout, stderr, writeFile };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readLadder).mockResolvedValue(READ);
  vi.mocked(ladderReport).mockReturnValue(REPORT);
  vi.mocked(readTwoWayDoors).mockResolvedValue({ changes: [], commits: [] });
  vi.mocked(twoWayDoorShare).mockReturnValue(SHARE);
});

it("prints the rungs, the climbs and falls apart, the weeks, and the problems as text", async () => {
  const { context, stdout, stderr } = contextOf();

  const code = await ladder.run(context);

  expect(code).toBe(0);
  expect(stderr).not.toHaveBeenCalled();
  expect(stdout).toHaveBeenCalledWith(
    [
      `Capability ladder as of ${ASOF}; climbs count from the rungs held at 2026-11-28T23:59:59.999Z`,
      "Capabilities:",
      "  kb-check (knowledge): rung built, status built, matches",
      "Time to first live capability, ship-an-app: none live yet; 12 days so far, counted from 2026-11-29T00:17:34.000Z",
      "Climbs and falls, never netted: climbs 3, falls 1",
      "  kore-local: climbs 3, falls 1",
      "Weeks:",
      "  2026-11-30: climbs 3, falls 1; kore-local: climbs 3, falls 1",
      "two-way lines",
      "Mismatches: none",
      "Problems:",
      `  kb-check: ${PROBLEM}`,
      "Not measured:",
      ...NOT_MEASURED.map((limit) => `  ${limit}`),
      "",
    ].join("\n"),
  );
});

it("prints the same figures as one JSON object, with the stated limits", async () => {
  const { context, stdout } = contextOf(true);

  await ladder.run(context);

  expect(JSON.parse(String(stdout.mock.calls[0]?.[0]))).toEqual({
    asOf: ASOF,
    startingPosition: "2026-11-28T23:59:59.999Z",
    capabilities: [
      {
        id: "kb-check",
        domain: "knowledge",
        file: FILE,
        status: "built",
        rung: "built",
        mismatch: false,
        products: ["kore-local"],
      },
    ],
    climbs: {
      overall: { climbs: 3, falls: 1 },
      byProduct: { "kore-local": { climbs: 3, falls: 1 } },
      weeks: REPORT.climbs.weeks,
    },
    mismatches: [],
    problems: [{ capability: "kb-check", item: 2343, message: PROBLEM }],
    firstLive: REPORT.firstLive,
    twoWayDoors: SHARE,
    defaultShare: { weeks: [] },
    notMeasured: NOT_MEASURED,
    skippedLines: 0,
  });
});

it("prints a null rung in JSON, and names the mismatch, for a capability whose status its computed rung does not match", async () => {
  vi.mocked(ladderReport).mockReturnValue({
    ...REPORT,
    capabilities: [
      {
        id: "idea",
        domain: "knowledge",
        file: FILE,
        status: "decided",
        rung: undefined,
        mismatch: true,
        products: ["kore-local"],
      },
    ],
    problems: [],
  });
  const json = contextOf(true);
  const text = contextOf();

  await ladder.run(json.context);
  await ladder.run(text.context);

  expect(JSON.parse(String(json.stdout.mock.calls[0]?.[0]))).toMatchObject({
    capabilities: [{ id: "idea", rung: null, mismatch: true }],
    mismatches: [{ id: "idea", status: "decided", rung: null }],
  });
  const printed = String(text.stdout.mock.calls[0]?.[0]);
  expect(printed).toContain(
    "  idea (knowledge): rung none, status decided, MISMATCH",
  );
  expect(printed).toContain(
    "Mismatches:\n  idea: status decided, computed rung none\n",
  );
});

it("prints a kb finding as a line with its file, line, message and fix", async () => {
  vi.mocked(readLadder).mockResolvedValue({
    ...READ,
    problems: [
      {
        file: FILE,
        line: 3,
        message: "capabilities entry has no status",
        fix: "add status: to the capability",
      },
    ],
  });
  const { context, stdout } = contextOf(true);

  await ladder.run(context);

  expect(JSON.parse(String(stdout.mock.calls[0]?.[0])).problems[0]).toEqual({
    message: `${FILE}:3: capabilities entry has no status; add status: to the capability`,
  });
});

it("says that nothing is listed and that no rung moved, rather than printing empty lists", async () => {
  vi.mocked(ladderReport).mockReturnValue({
    ...REPORT,
    capabilities: [],
    climbs: { overall: { climbs: 0, falls: 0 }, byProduct: {}, weeks: [] },
    problems: [],
  });
  const { context, stdout } = contextOf();

  await ladder.run(context);

  const printed = String(stdout.mock.calls[0]?.[0]);
  expect(printed).toContain(
    "Capabilities: none listed in any CAPABILITIES.md\n",
  );
  expect(printed).toContain(
    "Climbs and falls, never netted: climbs 0, falls 0\n",
  );
  expect(printed).toContain(
    "Weeks: no rung moved after the starting position\n",
  );
  expect(printed).toContain("Mismatches: none\nProblems: none\n");
});

it("prints how many ledger lines were left out, after the report", async () => {
  vi.mocked(readLadder).mockResolvedValue({ ...READ, skipped: 2 });
  const { context, stdout } = contextOf();

  await ladder.run(context);

  expect(
    String(stdout.mock.calls[0]?.[0]).endsWith(
      "skipped 2 malformed ledger line(s)\n",
    ),
  ).toBe(true);
});

it("computes the report as of the clock, from what it read", async () => {
  const reads = {
    ...READ,
    capabilities: [],
    reverts: [{ reverted: "1111", at: new Date(ASOF) }],
    reopens: [{ number: 2343, at: new Date(ASOF) }],
    closes: new Map([[2343, new Date(ASOF)]]),
  };
  vi.mocked(readLadder).mockResolvedValue(reads);
  const { context } = contextOf();

  await ladder.run(context);

  expect(ladderReport).toHaveBeenCalledWith(
    {
      capabilities: [],
      items: reads.items,
      reverts: reads.reverts,
      reopens: reads.reopens,
      closes: reads.closes,
      adrs: reads.adrs,
      proofs: reads.proofs,
      activations: reads.activations,
    },
    new Date(ASOF),
  );
});

it("reports a read error on stderr with exit 1, and prints nothing on stdout", async () => {
  vi.mocked(readLadder).mockResolvedValue({
    error:
      "gh could not tell which repository this is; run it inside the repository.",
  });
  const { context, stdout, stderr } = contextOf();

  const code = await ladder.run(context);

  expect(code).toBe(1);
  expect(stdout).not.toHaveBeenCalled();
  expect(stderr).toHaveBeenCalledWith(
    "gh could not tell which repository this is; run it inside the repository.\n",
  );
});

it("reports a read error as a JSON error object under --json", async () => {
  vi.mocked(readLadder).mockResolvedValue({ error: "no ledger here" });
  const { context, stderr } = contextOf(true);

  await ladder.run(context);

  expect(stderr).toHaveBeenCalledWith('{"error":"no ledger here"}\n');
});

it("writes nothing", async () => {
  const { context, writeFile } = contextOf();

  await ladder.run(context);

  expect(writeFile).not.toHaveBeenCalled();
});
