// Each capability's computed rung, through the shared rung function, from the facts the adapter shapes; a capability with no decided evidence is a problem and no status (ADR 0193, #2281). The adapter and the rung function are mocked, so this spec tests only the planner's own steps (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, it, vi } from "vitest";
import { capabilityRung } from "../flow/index.js";
import type { Capability } from "../kb/index.js";
import {
  decidedOf,
  factsOf,
  type FlagFacts,
  type ItemFacts,
} from "./evidence.js";
import type { GatheredFacts } from "./gather.js";
import { planStatuses } from "./plan.js";

vi.mock("./evidence.js", () => ({ decidedOf: vi.fn(), factsOf: vi.fn() }));
vi.mock("../flow/index.js", () => ({ capabilityRung: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

const ADRS: ReadonlyMap<number, string> = new Map([[193, "accepted"]]);
const AS_OF = new Date("2026-11-29T00:00:00Z");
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

const IMPL: ItemFacts = {
  number: 2278,
  labels: ["shape:impl"],
  closed: true,
  shippedByMerge: true,
};

const FACTS: GatheredFacts = {
  items: new Map([[2278, IMPL]]),
  flags: new Map([
    ["kb-check.flag", { declared: true, liveRun: false, activated: false }],
  ]),
};

it("computes each capability's rung from its adapted facts as of the time, in file order", () => {
  const first = capability("kb-check", { items: [2278] });
  const second = capability("kb-links", { items: [] });
  vi.mocked(decidedOf).mockReturnValue(true);
  vi.mocked(factsOf)
    .mockReturnValueOnce({
      items: [],
      acceptedAdrs: [],
      proofs: [],
      activations: [],
    })
    .mockReturnValueOnce({
      items: [],
      acceptedAdrs: [],
      proofs: [],
      activations: [],
    });
  vi.mocked(capabilityRung)
    .mockReturnValueOnce("built")
    .mockReturnValueOnce("decided");

  const plan = planStatuses([first, second], ADRS, FACTS, AS_OF);

  expect(plan.statuses.map((row) => [row.capability.id, row.computed])).toEqual(
    [
      ["kb-check", "built"],
      ["kb-links", "decided"],
    ],
  );
  expect(plan.problems).toEqual([]);
  expect(factsOf).toHaveBeenNthCalledWith(
    1,
    first,
    [IMPL],
    ADRS,
    FACTS.flags.get("kb-check.flag"),
    AS_OF,
  );
  expect(factsOf).toHaveBeenNthCalledWith(2, second, [], ADRS, NO_FLAG, AS_OF);
  expect(capabilityRung).toHaveBeenNthCalledWith(
    1,
    vi.mocked(factsOf).mock.results[0]?.value,
    AS_OF,
  );
});

it("reads no flag facts for a flag: none capability", () => {
  const none = capability("kb-links", {
    flag: { kind: "none", reason: "no-behaviour-change" },
  });
  vi.mocked(decidedOf).mockReturnValue(true);
  vi.mocked(capabilityRung).mockReturnValue("decided");
  planStatuses([none], ADRS, FACTS, AS_OF);
  expect(factsOf).toHaveBeenCalledWith(none, [], ADRS, NO_FLAG, AS_OF);
});

it("makes a capability with no decided evidence a problem, with no status and no rung computed", () => {
  const undecided = capability("kb-check", { line: 9 });
  vi.mocked(decidedOf).mockReturnValue(false);

  const plan = planStatuses([undecided], ADRS, FACTS, AS_OF);

  expect(plan.statuses).toEqual([]);
  expect(plan.problems).toEqual([
    {
      file: "docs/domains/knowledge/CAPABILITIES.md",
      line: 9,
      message: "capability kb-check has no decided evidence",
      fix: expect.stringContaining("shape:decision"),
    },
  ]);
  expect(capabilityRung).not.toHaveBeenCalled();
});
