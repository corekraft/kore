// The ladder report's accepted-ADR facts: each capability gets the accept date of each accepted ADR it lists in decided-by, and no other. capabilityRung, firstLiveAt, ladderClimbs and firstLiveOf are the same domain's helpers, so they are mocked here (ADR 0098).
import { beforeEach, expect, it, vi } from "vitest";
import type { Capability } from "../kb/index.js";
import { capabilityRung, firstLiveAt } from "./ladder-rungs.js";
import { ladderClimbs } from "./ladder-climbs.js";
import { firstLiveOf, type FirstLive } from "./ladder-first-live.js";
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
const ACCEPTED_AT = new Date("2026-11-28T00:00:00Z");
const EARLIER_AT = new Date("2026-11-01T00:00:00Z");
const CLIMBS = {
  overall: { climbs: 0, falls: 0 },
  byProduct: {},
  weeks: [],
};
const OPEN_FIRST_LIVE: FirstLive = {
  product: "ship-an-app",
  from: "2026-11-29T00:17:34.000Z",
  live: false,
  days: 12,
  capability: null,
  liveAt: null,
};

const capability = (overrides: Partial<Capability> = {}): Capability => ({
  file: "docs/domains/knowledge/CAPABILITIES.md",
  domain: "knowledge",
  id: "kb-check",
  title: "Knowledge health check",
  status: "decided",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [],
  line: 1,
  decidedBy: [],
  environments: new Map(),
  ...overrides,
});

/** The report's input with no items, no reverts and no flag records; the ADR accept dates are the ones given. */
const input = (overrides: Partial<LadderInput> = {}): LadderInput => ({
  capabilities: [capability()],
  items: new Map(),
  reverts: [],
  proofs: new Map(),
  activations: new Map(),
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(capabilityRung).mockReturnValue("decided");
  vi.mocked(firstLiveAt).mockReturnValue(undefined);
  vi.mocked(firstLiveOf).mockReturnValue(OPEN_FIRST_LIVE);
  vi.mocked(ladderClimbs).mockReturnValue(CLIMBS);
});

it("gives a capability the accept date of each accepted ADR it lists in decided-by, so decided holds from that date", () => {
  ladderReport(
    input({
      capabilities: [capability({ decidedBy: [193] })],
      adrs: new Map([[193, ACCEPTED_AT]]),
    }),
    ASOF,
  );

  expect(capabilityRung).toHaveBeenCalledWith(
    expect.objectContaining({ acceptedAdrs: [ACCEPTED_AT] }),
    ASOF,
  );
});

it("counts no ADR the capability does not list in decided-by, and no listed ADR that has no accept date", () => {
  ladderReport(
    input({
      capabilities: [capability({ decidedBy: [193, 190] })],
      adrs: new Map([
        [193, ACCEPTED_AT],
        [7, EARLIER_AT],
      ]),
    }),
    ASOF,
  );

  expect(capabilityRung).toHaveBeenCalledWith(
    expect.objectContaining({ acceptedAdrs: [ACCEPTED_AT] }),
    ASOF,
  );
});

it("gives a capability with no decided-by no accepted ADR, even when the ADRs map names some", () => {
  ladderReport(input({ adrs: new Map([[193, ACCEPTED_AT]]) }), ASOF);

  expect(capabilityRung).toHaveBeenCalledWith(
    expect.objectContaining({ acceptedAdrs: [] }),
    ASOF,
  );
});

it("reads a report with no ADR map as no accepted ADR, so an older caller keeps its rungs", () => {
  ladderReport(
    input({ capabilities: [capability({ decidedBy: [193] })] }),
    ASOF,
  );

  expect(capabilityRung).toHaveBeenCalledWith(
    expect.objectContaining({ acceptedAdrs: [] }),
    ASOF,
  );
});
