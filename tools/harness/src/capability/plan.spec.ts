// Each capability's computed rung, from the evidence the facts give it; a capability with no decided evidence is a problem and no status (ADR 0193, #2281). The evidence rule and the rung function are mocked, so this spec tests only the planner's own steps (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, it, vi } from "vitest";
import { capabilityRung } from "../flow/index.js";
import type { Capability } from "../kb/index.js";
import { rungEvidence, type FlagFacts, type ItemFacts } from "./evidence.js";
import type { GatheredFacts } from "./gather.js";
import { planStatuses } from "./plan.js";

vi.mock("./evidence.js", () => ({ rungEvidence: vi.fn() }));
vi.mock("../flow/index.js", () => ({ capabilityRung: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

const ADRS: ReadonlyMap<number, string> = new Map([[193, "accepted"]]);
const NO_FLAG: FlagFacts = {
  declared: false,
  liveRun: false,
  activated: false,
};

function capability(
  id: string,
  overrides: Partial<Capability> = {},
): Capability {
  return {
    file: "docs/domains/knowledge/CAPABILITIES.md",
    domain: "knowledge",
    line: 6,
    id,
    title: id,
    status: "decided",
    flag: { kind: "flag", name: `${id}.flag` },
    products: ["kore-local"],
    items: [],
    decidedBy: [],
    environments: new Map(),
    ...overrides,
  };
}

it("computes each capability's rung from its items and flag facts, in file order", () => {
  const first = capability("kb-check", { items: [2278] });
  const second = capability("kb-links", {
    flag: { kind: "none", reason: "no-behaviour-change" },
    items: [2279],
  });
  const impl: ItemFacts = {
    number: 2278,
    labels: ["shape:impl"],
    closed: true,
    shippedByMerge: true,
  };
  const link: ItemFacts = {
    number: 2279,
    labels: ["shape:impl"],
    closed: true,
    shippedByMerge: true,
  };
  const facts: GatheredFacts = {
    items: new Map([
      [2278, impl],
      [2279, link],
    ]),
    flags: new Map([
      ["kb-check.flag", { declared: true, liveRun: false, activated: false }],
    ]),
  };
  vi.mocked(rungEvidence).mockReturnValue({
    decided: true,
    contract: false,
    built: true,
    proven: false,
    live: false,
  });
  vi.mocked(capabilityRung)
    .mockReturnValueOnce("built")
    .mockReturnValueOnce("built");

  const plan = planStatuses([first, second], ADRS, facts);

  expect(rungEvidence).toHaveBeenNthCalledWith(1, first, [impl], ADRS, {
    declared: true,
    liveRun: false,
    activated: false,
  });
  expect(rungEvidence).toHaveBeenNthCalledWith(
    2,
    second,
    [link],
    ADRS,
    NO_FLAG,
  );
  expect(plan).toEqual({
    statuses: [
      { capability: first, computed: "built" },
      { capability: second, computed: "built" },
    ],
    problems: [],
  });
});

it("reports a capability with no decided evidence as a problem that names it, and gives it no status", () => {
  const undecided = capability("kb-check");
  vi.mocked(rungEvidence).mockReturnValue({
    decided: false,
    contract: true,
    built: true,
    proven: false,
    live: false,
  });
  vi.mocked(capabilityRung).mockReturnValue(null);

  const plan = planStatuses([undecided], ADRS, {
    items: new Map(),
    flags: new Map(),
  });

  expect(plan.statuses).toEqual([]);
  expect(plan.problems).toEqual([
    {
      file: "docs/domains/knowledge/CAPABILITIES.md",
      line: 6,
      message: "capability kb-check has no decided evidence",
      fix: "close a decision issue among its items (labelled shape:decision), or list an accepted ADR in decided-by; a capability enters CAPABILITIES.md only once it is decided",
    },
  ]);
});
