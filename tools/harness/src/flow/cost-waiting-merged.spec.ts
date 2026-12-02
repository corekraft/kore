import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { mergedChangesIn } from "./cost-waiting-merged.js";
import { firstTime } from "./github-waits.js";
import { linkedAgents } from "./writer-join.js";
import {
  type MergedChangeDollars,
  writerDollarsIn,
  type WriterDollars,
} from "./writer-attribution.js";

vi.mock("./writer-attribution.js", () => ({ writerDollarsIn: vi.fn() }));
vi.mock("./writer-join.js", () => ({ linkedAgents: vi.fn() }));
vi.mock("./cost-waiting-support.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cost-waiting-support.js")>()),
  tokenPricesOf: vi.fn(() => ({})),
}));
vi.mock("./github-waits.js", () => ({
  time: (event: LedgerEvent) => Date.parse(event.occurredAt),
  firstTime: vi.fn(
    (events: LedgerEvent[], match: (e: LedgerEvent) => boolean) =>
      events
        .filter(match)
        .map((e) => Date.parse(e.occurredAt))
        .sort((a, b) => a - b)[0],
  ),
}));

const MINUTE = 60_000;
const BASE = Date.parse("2026-11-18T10:00:00Z");
const at = (minute: number) => new Date(BASE + minute * MINUTE).toISOString();
const WINDOW: [number, number] = [BASE - MINUTE, BASE + 100 * MINUTE];
const ledger = (fields: Partial<LedgerEvent>) => fields as LedgerEvent;
const EVENTS: LedgerEvent[] = [
  ledger({ kind: "session.launch", agent: "idea-7-writer", occurredAt: at(0) }),
  ledger({ kind: "pr.opened", number: 100, occurredAt: at(5) }),
  ledger({ kind: "pr.merged", number: 100, occurredAt: at(30) }),
  ledger({ kind: "pr.merged", number: 101, occurredAt: at(50) }),
];

const attributed = (writer: number, reviewer: number): WriterDollars => ({
  changes: [
    { number: 100, tier: "haiku", writer, reviewer, unpriced: [] },
    {
      number: 101,
      tier: undefined,
      writer: undefined,
      reviewer: 0,
      unpriced: [],
    },
  ],
  shared: {
    judge: 0,
    orchestrate: 0,
    judgeUnpriced: [],
    orchestrateUnpriced: [],
    orchestrateBasis: { basis: "none", recordedModels: [], assumedTokens: 0 },
  },
  unmergedWriterSessions: 0,
});

const OPTIONS = { prices: {}, minimum: 1 };

describe("merged change rows: all-in figures and their times", () => {
  beforeEach(() => {
    vi.mocked(linkedAgents).mockReturnValue(new Map([[100, "idea-7-writer"]]));
    vi.mocked(writerDollarsIn)
      .mockReturnValueOnce(attributed(7, 1))
      .mockReturnValueOnce(attributed(3_000_000, 1_000_000));
  });

  it("reads each change's all-in dollars and tokens, its launch-to-merge and its open-to-merge seconds", () => {
    const merged = mergedChangesIn(EVENTS, WINDOW, OPTIONS);

    expect(merged.changes).toEqual([
      {
        number: 100,
        joined: true,
        dollars: 8,
        tokens: 4_000_000,
        launchToMergeSeconds: 1800,
        waitSeconds: 1500,
      },
      {
        number: 101,
        joined: false,
        dollars: null,
        tokens: null,
        launchToMergeSeconds: null,
        waitSeconds: null,
      },
    ]);
  });

  it("measures the joined changes' median and p90 once the joined count reaches the minimum", () => {
    const merged = mergedChangesIn(EVENTS, WINDOW, OPTIONS);

    expect(merged).toMatchObject({
      status: "measured",
      joined: 1,
      needed: 1,
      dollars: { total: 8, median: 8, p90: 8 },
      tokens: { total: 4_000_000, median: 4_000_000, p90: 4_000_000 },
    });
  });

  it("reads the merged changes as insufficient, with no summary, below the minimum joined", () => {
    const merged = mergedChangesIn(EVENTS, WINDOW, { prices: {}, minimum: 2 });

    expect(merged.status).toBe("insufficient");
    expect(merged).not.toHaveProperty("dollars");
    expect(merged.joined).toBe(1);
  });
});

describe("an unpriced model is named, never read as zero", () => {
  beforeEach(() => {
    vi.mocked(linkedAgents).mockReturnValue(new Map([[100, "idea-7-writer"]]));
  });

  const withUnpriced = (
    change: string[],
    judge: string[],
    orchestrate: string[],
  ): WriterDollars => {
    const base = attributed(7, 1);
    return {
      ...base,
      changes: base.changes.map((c) =>
        c.number === 100 ? { ...c, unpriced: change } : c,
      ),
      shared: {
        ...base.shared,
        judgeUnpriced: judge,
        orchestrateUnpriced: orchestrate,
      },
    };
  };
  const reading = (dollars: WriterDollars) => {
    vi.mocked(writerDollarsIn)
      .mockReset()
      .mockReturnValueOnce(dollars)
      .mockReturnValueOnce(attributed(3_000_000, 1_000_000));
    return mergedChangesIn(EVENTS, WINDOW, OPTIONS);
  };

  it("reads insufficient prices naming a joined change's model, with no summary and its dollars null", () => {
    const merged = reading(withUnpriced(["zeta"], [], []));

    expect(merged).toMatchObject({
      status: "insufficient prices",
      models: ["zeta"],
      joined: 1,
    });
    expect(merged).not.toHaveProperty("dollars");
    expect(merged).not.toHaveProperty("tokens");
    expect(merged.changes[0]?.dollars).toBeNull();
    expect(merged.changes[0]?.tokens).toBe(4_000_000);
  });

  it("names the shared judge and orchestrating models too, sorted and each once", () => {
    const merged = reading(withUnpriced(["b"], ["b", "a"], ["c"]));

    expect(merged).toMatchObject({
      status: "insufficient prices",
      models: ["a", "b", "c"],
    });
  });

  it("nulls every joined change's dollars when only the shared spend is unpriced", () => {
    const merged = reading(withUnpriced([], ["a"], []));

    expect(merged.status).toBe("insufficient prices");
    expect(merged.changes[0]?.dollars).toBeNull();
  });

  it("checks prices before the minimum, so too few joined changes still name the model", () => {
    vi.mocked(writerDollarsIn)
      .mockReset()
      .mockReturnValueOnce(withUnpriced(["zeta"], [], []))
      .mockReturnValueOnce(attributed(1, 1));

    const merged = mergedChangesIn(EVENTS, WINDOW, {
      prices: {},
      minimum: 5,
    });

    expect(merged.status).toBe("insufficient prices");
    expect(merged.models).toEqual(["zeta"]);
  });
});

const numbersOf = (count: number) =>
  Array.from({ length: count }, (_, i) => 100 + i);

/** Every change joined by its own writer: launched at minute 0, opened at 5, merged at 30. */
const eventsOf = (count: number): LedgerEvent[] =>
  numbersOf(count).flatMap((number) => [
    ledger({
      kind: "session.launch",
      agent: `writer-${number}`,
      occurredAt: at(0),
    }),
    ledger({ kind: "pr.opened", number, occurredAt: at(5) }),
    ledger({ kind: "pr.merged", number, occurredAt: at(30) }),
  ]);

/** Reads the merged changes of `events` with `count` joined changes, each written by `writer-<number>`. */
const readMerged = (events: LedgerEvent[], count: number) => {
  const row = (number: number): MergedChangeDollars => ({
    number,
    tier: "haiku",
    writer: 7,
    reviewer: 1,
    unpriced: [],
  });
  vi.mocked(linkedAgents).mockReturnValue(
    new Map(numbersOf(count).map((n): [number, string] => [n, `writer-${n}`])),
  );
  const dollars = { ...attributed(7, 1), changes: numbersOf(count).map(row) };
  vi.mocked(writerDollarsIn)
    .mockReset()
    .mockReturnValueOnce(dollars)
    .mockReturnValueOnce(dollars);
  return mergedChangesIn(events, WINDOW, OPTIONS);
};

describe("the first times come from one pass over the events, not a scan per change", () => {
  /** How many first-time scans reading `count` joined merged changes made. */
  const scansFor = (count: number): number => {
    vi.mocked(firstTime).mockClear();
    readMerged(eventsOf(count), count);
    return vi.mocked(firstTime).mock.calls.length;
  };

  it("makes the same number of first-time scans however many merged changes it reads", () => {
    expect(scansFor(6)).toBe(scansFor(1));
  });

  it("reads each of six changes' launch-to-merge and open-to-merge seconds from its own events", () => {
    const merged = readMerged(eventsOf(6), 6);

    expect(merged.changes).toEqual(
      numbersOf(6).map((number) =>
        expect.objectContaining({
          number,
          joined: true,
          launchToMergeSeconds: 1800,
          waitSeconds: 1500,
        }),
      ),
    );
  });

  it("takes each key's earliest merge, open and launch, whatever order the events come in", () => {
    const merged = readMerged(
      [
        ledger({ kind: "pr.merged", number: 100, occurredAt: at(40) }),
        ledger({ kind: "pr.merged", number: 100, occurredAt: at(30) }),
        ledger({ kind: "pr.opened", number: 100, occurredAt: at(9) }),
        ledger({ kind: "pr.opened", number: 100, occurredAt: at(5) }),
        ledger({
          kind: "session.launch",
          agent: "writer-100",
          occurredAt: at(2),
        }),
        ledger({
          kind: "session.launch",
          agent: "writer-100",
          occurredAt: at(0),
        }),
      ],
      1,
    );

    expect(merged.changes[0]).toMatchObject({
      launchToMergeSeconds: 1800,
      waitSeconds: 1500,
    });
  });
});
