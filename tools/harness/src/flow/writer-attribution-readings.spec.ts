import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { writerDollarsIn } from "./writer-attribution.js";
import { readingsOf, spendBefore } from "./writer-dollars.js";
import { linkedAgents, writerGroup } from "./writer-join.js";
import { event } from "./writer-cost-support.js";

// ADR 0098: writerDollarsIn is the unit; every collaborator is a mock, and the test counts how
// often the events are scanned for the token.split readings (#2765).
vi.mock("./writer-dollars.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./writer-dollars.js")>()),
  readingsOf: vi.fn(() => []),
  spendBefore: vi.fn(() => new Map()),
  spendFromReadings: vi.fn(() => new Map()),
  priceCounts: vi.fn(() => 0),
}));
vi.mock("./stage-of.js", () => ({
  tokenStageResolver: vi.fn(() => () => "write"),
}));
vi.mock("./github-waits.js", () => ({
  time: (e: { occurredAt: string }) => Date.parse(e.occurredAt),
}));
vi.mock("./scope.js", () => ({
  inWindow: (window: [number, number], at: number) =>
    at >= window[0] && at < window[1],
}));
vi.mock("./wip.js", () => ({ median: vi.fn(() => 0) }));
vi.mock("./writer-join.js", () => ({
  linkedAgents: vi.fn(() => new Map<number, string>()),
  pricedLaunches: vi.fn(() => []),
  tierOfLinked: vi.fn(() => undefined),
  writerGroup: vi.fn(() => undefined),
}));
vi.mock("./writer-orchestrate.js", () => ({
  orchestrateDollarsIn: vi.fn(() => ({
    basis: "recorded",
    recordedModels: [],
    assumedTokens: 0,
    recorded: 0,
    assumed: 0,
    unpriced: [],
  })),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("writer dollars: the token.split readings are scanned once per call", () => {
  it("scans the events for the readings once for six merged changes, not once per change", () => {
    const merges = [1, 2, 3, 4, 5, 6].map((n) =>
      event(n * 100, "pr.merged", { number: n }),
    );
    vi.mocked(linkedAgents).mockReturnValue(
      new Map(merges.map((m) => [m.number ?? 0, "a-writer"] as const)),
    );
    vi.mocked(writerGroup).mockReturnValue(["a-writer"]);

    writerDollarsIn(merges as LedgerEvent[], [0, 10_000], {});

    const scansOf = (calls: readonly (readonly unknown[])[]): number =>
      calls.filter(([events]) => events === merges).length;
    const scans =
      scansOf(vi.mocked(readingsOf).mock.calls) +
      scansOf(vi.mocked(spendBefore).mock.calls);
    expect(scans).toBe(1);
  });
});
