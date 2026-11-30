// The capability ladder's reopens: a reopened listed issue is undone from its reopen until its next close, so its rung is lost at the reopen and a fall is booked. capabilityRung, firstLiveAt, ladderClimbs and firstLiveOf are the same domain's helpers, so they are mocked here (ADR 0098).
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
const EPOCH = new Date(0);
const DONE = new Date("2026-12-01T10:00:00Z");
const REOPEN = new Date("2026-12-03T09:00:00Z");
const RECLOSE = new Date("2026-12-07T09:00:00Z");
const MERGE = "1111111111111111111111111111111111111111";
const DECISION = 2343;
const CLIMBS = { overall: { climbs: 0, falls: 0 }, byProduct: {}, weeks: [] };
const FIRST_LIVE: FirstLive = {
  product: "ship-an-app",
  from: "2026-11-29T00:17:34.000Z",
  live: false,
  days: 12,
  capability: null,
  liveAt: null,
};

const capability = (): Capability => ({
  file: "docs/domains/knowledge/CAPABILITIES.md",
  domain: "knowledge",
  id: "kb-check",
  title: "Knowledge health check",
  status: "built",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [2278, DECISION],
  line: 1,
  decidedBy: [],
  environments: new Map(),
});

/** The report's input: the implementation merged by DONE, and the decision open now unless the test closes it. */
const input = (overrides: Partial<LadderInput> = {}): LadderInput => ({
  capabilities: [capability()],
  items: new Map([
    [2278, { role: "implementation", doneAt: DONE, mergeCommit: MERGE }],
    [DECISION, { role: "decision", doneAt: undefined }],
  ]),
  reverts: [],
  reopens: [],
  closes: new Map(),
  proofs: new Map(),
  activations: new Map(),
  ...overrides,
});

/** The first history's observations, as each read time and the doneAt of one listed item in it. */
function doneAtsOf(number: number) {
  const histories = vi.mocked(ladderClimbs).mock.calls[0]?.[0] ?? [];
  return (histories[0]?.observations ?? []).map((observation) => [
    observation.at,
    observation.facts.items.find((item) => item.number === number)?.doneAt,
  ]);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(capabilityRung).mockReturnValue("built");
  vi.mocked(firstLiveAt).mockReturnValue(undefined);
  vi.mocked(firstLiveOf).mockReturnValue(FIRST_LIVE);
  vi.mocked(ladderClimbs).mockReturnValue(CLIMBS);
});

it("undoes a reopened listed issue's doneAt from the reopen until its next close, so its rung is lost at the reopen and regained at the close", () => {
  ladderReport(
    input({
      items: new Map([
        [2278, { role: "implementation", doneAt: DONE, mergeCommit: MERGE }],
        [DECISION, { role: "decision", doneAt: RECLOSE }],
      ]),
      reopens: [{ number: DECISION, at: REOPEN }],
      closes: new Map([[DECISION, DONE]]),
    }),
    ASOF,
  );

  expect(doneAtsOf(DECISION)).toEqual([
    [EPOCH, undefined],
    [DONE, DONE],
    [REOPEN, undefined],
    [RECLOSE, RECLOSE],
  ]);
});

it("loses the rung of a reopened listed issue that is open now, from the reopen, using the close the ledger recorded before it", () => {
  ladderReport(
    input({
      reopens: [{ number: DECISION, at: REOPEN }],
      closes: new Map([[DECISION, DONE]]),
    }),
    ASOF,
  );

  expect(doneAtsOf(DECISION)).toEqual([
    [EPOCH, undefined],
    [DONE, DONE],
    [REOPEN, undefined],
  ]);
});

it("reads a reopened listed issue as done before its reopen, and as not done from the reopen until it closes again", () => {
  const reopened = input({
    items: new Map([
      [2278, { role: "implementation", doneAt: DONE, mergeCommit: MERGE }],
      [DECISION, { role: "decision", doneAt: RECLOSE }],
    ]),
    reopens: [{ number: DECISION, at: REOPEN }],
    closes: new Map([[DECISION, DONE]]),
  });

  ladderReport(reopened, new Date("2026-12-02T00:00:00Z"));
  expect(capabilityRung).toHaveBeenLastCalledWith(
    expect.objectContaining({
      items: [
        { role: "implementation", number: 2278, doneAt: DONE },
        { role: "decision", number: DECISION, doneAt: DONE },
      ],
    }),
    new Date("2026-12-02T00:00:00Z"),
  );

  ladderReport(reopened, new Date("2026-12-04T00:00:00Z"));
  expect(capabilityRung).toHaveBeenLastCalledWith(
    expect.objectContaining({
      items: [
        { role: "implementation", number: 2278, doneAt: DONE },
        { role: "decision", number: DECISION, doneAt: undefined },
      ],
    }),
    new Date("2026-12-04T00:00:00Z"),
  );
});

it("reads a second reopen of the same issue as undone with no done step before it, so it books no fall: the ledger holds one close per issue", () => {
  const SECOND_REOPEN = new Date("2026-12-05T09:00:00Z");
  ladderReport(
    input({
      reopens: [
        { number: DECISION, at: REOPEN },
        { number: DECISION, at: SECOND_REOPEN },
      ],
      closes: new Map([[DECISION, DONE]]),
    }),
    ASOF,
  );

  expect(doneAtsOf(DECISION)).toEqual([
    [EPOCH, undefined],
    [DONE, DONE],
    [REOPEN, undefined],
    [SECOND_REOPEN, undefined],
  ]);
});

it("ignores a reopen of an issue no listed item is, so its capability's history stays as it was", () => {
  ladderReport(input({ reopens: [{ number: 9999, at: REOPEN }] }), ASOF);

  expect(doneAtsOf(2278)).toEqual([[EPOCH, DONE]]);
});
