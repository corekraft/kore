// The capability ladder's report carries the falls of the same histories its climbs read, beside them and never netted into them. ladderReport's other reads are in ladder-report.spec.ts. capabilityRung, firstLiveAt, ladderClimbs, ladderFalls and firstLiveOf are the same domain's helpers, so they are mocked here (ADR 0098).
import { beforeEach, expect, it, vi } from "vitest";
import type { Capability } from "../kb/index.js";
import { ladderClimbs, ladderFalls, type LadderFall } from "./ladder-climbs.js";
import { firstLiveAt } from "./ladder-rungs.js";
import { firstLiveOf } from "./ladder-first-live.js";
import { ladderReport, type LadderInput } from "./ladder-report.js";

vi.mock("./ladder-rungs.js", () => ({
  capabilityRung: vi.fn(),
  firstLiveAt: vi.fn(),
}));
vi.mock("./ladder-climbs.js", () => ({
  ladderClimbs: vi.fn(),
  ladderFalls: vi.fn(),
}));
vi.mock("./ladder-first-live.js", () => ({ firstLiveOf: vi.fn() }));

const ASOF = new Date("2026-12-10T00:00:00Z");
const DONE = new Date("2026-12-01T10:00:00Z");
const CLIMBS = {
  overall: { climbs: 1, falls: 0 },
  byProduct: {},
  weeks: [],
};

/** A capability the report reads, with nothing listed: the falls come from the mocked helpers. */
const capability: Capability = {
  file: "docs/domains/knowledge/CAPABILITIES.md",
  domain: "knowledge",
  id: "kb-check",
  title: "Knowledge health check",
  status: "built",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [],
  line: 1,
  decidedBy: [],
  environments: new Map(),
};

const input: LadderInput = {
  capabilities: [capability],
  items: new Map(),
  reverts: [],
  proofs: new Map(),
  activations: new Map(),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(firstLiveAt).mockReturnValue(undefined);
  vi.mocked(firstLiveOf).mockReturnValue({
    product: "ship-an-app",
    from: "2026-11-29T00:17:34.000Z",
    live: false,
    days: 12,
    capability: null,
    liveAt: null,
  });
  vi.mocked(ladderClimbs).mockReturnValue(CLIMBS);
  vi.mocked(ladderFalls).mockReturnValue([]);
});

it("reports the falls beside the climbs, computed from the same histories the climbs read", () => {
  const falls: LadderFall[] = [
    { capability: "kb-check", product: "kore-local", rung: "built", at: DONE },
  ];
  vi.mocked(ladderFalls).mockReturnValue(falls);

  const report = ladderReport(input, ASOF);

  expect(report.falls).toBe(falls);
  expect(vi.mocked(ladderFalls).mock.calls[0]?.[0]).toEqual(
    vi.mocked(ladderClimbs).mock.calls[0]?.[0],
  );
});

it("leaves the climbs as ladderClimbs computed them, never netting the falls into them", () => {
  vi.mocked(ladderFalls).mockReturnValue([
    { capability: "kb-check", product: "kore-local", rung: "built", at: DONE },
  ]);

  const report = ladderReport(input, ASOF);

  expect(report.climbs).toBe(CLIMBS);
});

it("reports no falls when the histories hold none", () => {
  const report = ladderReport(input, ASOF);

  expect(report.falls).toEqual([]);
});
