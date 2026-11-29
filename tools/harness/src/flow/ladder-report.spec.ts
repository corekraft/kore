// The capability ladder's report: each capability's rung as of the time, its facts as the rung reads them, the revert that drops an item from its rung, the mismatches, the problems and the time to first live. capabilityRung, firstLiveAt, ladderClimbs and firstLiveOf are the same domain's helpers, so they are mocked here (ADR 0098).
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
vi.mock("./ladder-climbs.js", () => ({ ladderClimbs: vi.fn() }));
vi.mock("./ladder-first-live.js", () => ({ firstLiveOf: vi.fn() }));

const ASOF = new Date("2026-12-10T00:00:00Z");
const EPOCH = new Date(0);
const DONE = new Date("2026-12-01T10:00:00Z");
const REVERT = new Date("2026-12-05T09:00:00Z");
const LATER_REVERT = new Date("2026-12-06T09:00:00Z");
const MERGE = "1111111111111111111111111111111111111111";
const OTHER = "2222222222222222222222222222222222222222";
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
  status: "built",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [2278, 2343],
  line: 1,
  decidedBy: [],
  environments: new Map(),
  ...overrides,
});

/** The report's input: the items are the decision and the implementation, both merged or closed by DONE. */
const input = (overrides: Partial<LadderInput> = {}): LadderInput => ({
  capabilities: [capability()],
  items: new Map([
    [2278, { role: "implementation", doneAt: DONE, mergeCommit: MERGE }],
    [2343, { role: "decision", doneAt: DONE }],
  ]),
  reverts: [],
  proofs: new Map(),
  activations: new Map(),
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(capabilityRung).mockReturnValue("built");
  vi.mocked(firstLiveAt).mockReturnValue(undefined);
  vi.mocked(firstLiveOf).mockReturnValue(OPEN_FIRST_LIVE);
  vi.mocked(ladderClimbs).mockReturnValue(CLIMBS);
});

it("asks each capability's rung as of the time, from its items and its flag's proofs and activations, with no accepted ADR", () => {
  const proofs = [{ environment: "kore-vps", at: DONE }];
  const activations = [{ environment: "kore-vps", at: REVERT }];

  ladderReport(
    input({
      proofs: new Map([["kb.health", proofs]]),
      activations: new Map([["kb.health", activations]]),
    }),
    ASOF,
  );

  expect(capabilityRung).toHaveBeenCalledWith(
    {
      items: [
        { role: "implementation", number: 2278, doneAt: DONE },
        { role: "decision", number: 2343, doneAt: DONE },
      ],
      acceptedAdrs: [],
      proofs,
      activations,
    },
    ASOF,
  );
});

it("gives a capability with no flag no proofs and no activations, so it cannot reach live", () => {
  const capabilityWithoutFlag = capability({
    flag: { kind: "none", reason: "docs only" },
  });

  ladderReport(
    input({
      capabilities: [capabilityWithoutFlag],
      proofs: new Map([["kb.health", [{ environment: "kore-vps", at: DONE }]]]),
      activations: new Map([
        ["kb.health", [{ environment: "kore-vps", at: DONE }]],
      ]),
    }),
    ASOF,
  );

  expect(capabilityRung).toHaveBeenCalledWith(
    expect.objectContaining({ proofs: [], activations: [] }),
    ASOF,
  );
});

it("keeps an item with no role out of every rung and reports it as a problem", () => {
  const report = ladderReport(
    input({
      items: new Map([
        [2278, { role: "implementation", doneAt: DONE, mergeCommit: MERGE }],
        [2343, { role: undefined, doneAt: DONE }],
      ]),
    }),
    ASOF,
  );

  expect(capabilityRung).toHaveBeenCalledWith(
    expect.objectContaining({
      items: [{ role: "implementation", number: 2278, doneAt: DONE }],
    }),
    ASOF,
  );
  expect(report.problems).toEqual([
    {
      capability: "kb-check",
      item: 2343,
      message:
        "#2343 has no role: its issue or pull request has no shape:decision, shape:contract or shape:impl label, so it counts toward no rung",
    },
  ]);
});

it("ties a revert to the listed item whose merge commit it reverts, and drops that item from its rung from the revert on", () => {
  const report = ladderReport(
    input({ reverts: [{ reverted: MERGE, at: REVERT }] }),
    ASOF,
  );

  expect(ladderClimbs).toHaveBeenCalledWith([
    {
      capability: "kb-check",
      products: ["kore-local"],
      observations: [
        {
          at: EPOCH,
          facts: {
            items: [
              { role: "implementation", number: 2278, doneAt: DONE },
              { role: "decision", number: 2343, doneAt: DONE },
            ],
            acceptedAdrs: [],
            proofs: [],
            activations: [],
          },
        },
        {
          at: REVERT,
          facts: {
            items: [
              { role: "implementation", number: 2278, doneAt: undefined },
              { role: "decision", number: 2343, doneAt: DONE },
            ],
            acceptedAdrs: [],
            proofs: [],
            activations: [],
          },
        },
      ],
    },
  ]);
  expect(report.climbs).toBe(CLIMBS);
});

it("adds each revert's observation with every earlier revert still in effect", () => {
  ladderReport(
    input({
      items: new Map([
        [2278, { role: "implementation", doneAt: DONE, mergeCommit: MERGE }],
        [2343, { role: "decision", doneAt: DONE, mergeCommit: OTHER }],
      ]),
      reverts: [
        { reverted: OTHER, at: LATER_REVERT },
        { reverted: MERGE, at: REVERT },
      ],
    }),
    ASOF,
  );

  const [history] = vi.mocked(ladderClimbs).mock.calls[0] ?? [];
  expect(history?.[0]?.observations.map((o) => o.at)).toEqual([
    EPOCH,
    REVERT,
    LATER_REVERT,
  ]);
  expect(history?.[0]?.observations[2]?.facts.items).toEqual([
    { role: "implementation", number: 2278, doneAt: undefined },
    { role: "decision", number: 2343, doneAt: undefined },
  ]);
});

it("books no fall for a revert of a commit no listed item merged", () => {
  ladderReport(input({ reverts: [{ reverted: OTHER, at: REVERT }] }), ASOF);

  const [history] = vi.mocked(ladderClimbs).mock.calls[0] ?? [];
  expect(history?.[0]?.observations).toEqual([
    expect.objectContaining({ at: EPOCH }),
  ]);
  expect(history?.[0]?.observations).toHaveLength(1);
});

it("reads the facts in effect at the as-of time, so a revert after it has not yet dropped the item", () => {
  ladderReport(
    input({ reverts: [{ reverted: MERGE, at: LATER_REVERT }] }),
    REVERT,
  );

  expect(capabilityRung).toHaveBeenCalledWith(
    expect.objectContaining({
      items: [
        { role: "implementation", number: 2278, doneAt: DONE },
        { role: "decision", number: 2343, doneAt: DONE },
      ],
    }),
    REVERT,
  );
});

it("reports a mismatch where the hand-written status differs from the computed rung, including no rung", () => {
  vi.mocked(capabilityRung)
    .mockReturnValueOnce("built")
    .mockReturnValueOnce("contract")
    .mockReturnValueOnce(undefined);

  const report = ladderReport(
    input({
      capabilities: [
        capability({ id: "kb-check", status: "built" }),
        capability({ id: "ladder", status: "built" }),
        capability({ id: "idea", status: "decided" }),
      ],
    }),
    ASOF,
  );

  expect(report.capabilities).toEqual([
    {
      id: "kb-check",
      domain: "knowledge",
      file: "docs/domains/knowledge/CAPABILITIES.md",
      status: "built",
      rung: "built",
      mismatch: false,
      products: ["kore-local"],
    },
    {
      id: "ladder",
      domain: "knowledge",
      file: "docs/domains/knowledge/CAPABILITIES.md",
      status: "built",
      rung: "contract",
      mismatch: true,
      products: ["kore-local"],
    },
    {
      id: "idea",
      domain: "knowledge",
      file: "docs/domains/knowledge/CAPABILITIES.md",
      status: "decided",
      rung: undefined,
      mismatch: true,
      products: ["kore-local"],
    },
  ]);
});

it("books a capability's climbs to its first listed product, and gives a capability with no product no history", () => {
  ladderReport(
    input({
      capabilities: [
        capability({ id: "kb-check", products: ["kore-local", "kore-vps"] }),
        capability({ id: "unlisted", products: [] }),
      ],
    }),
    ASOF,
  );

  const histories = vi.mocked(ladderClimbs).mock.calls[0]?.[0] ?? [];
  expect(histories.map((history) => history.capability)).toEqual(["kb-check"]);
  expect(histories[0]?.products).toEqual(["kore-local", "kore-vps"]);
});

it("gives each capability's first live moment to the time-to-live figure, with its products", () => {
  const LIVE_AT = new Date("2026-12-05T10:00:00Z");
  vi.mocked(firstLiveAt).mockReturnValue(LIVE_AT);

  const report = ladderReport(
    input({
      capabilities: [
        capability({ id: "kb-check", products: ["ship-an-app", "kore-local"] }),
      ],
    }),
    ASOF,
  );

  expect(report.firstLive).toBe(OPEN_FIRST_LIVE);
  expect(firstLiveOf).toHaveBeenCalledWith(
    [
      {
        id: "kb-check",
        products: ["ship-an-app", "kore-local"],
        liveAt: LIVE_AT,
      },
    ],
    ASOF,
  );
});
