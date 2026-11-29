// The adapter from a capability's evidence to the facts the shared rung function reads: its items by role, its accepted ADRs, and its vps proofs and activations, all as of the time given (ADR 0098: pure, so nothing is mocked).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { describe, expect, it } from "vitest";
import type { Capability } from "../kb/index.js";
import {
  decidedOf,
  factsOf,
  type FlagFacts,
  type ItemFacts,
} from "./evidence.js";

const ADRS: ReadonlyMap<number, string> = new Map([
  [193, "accepted"],
  [190, "proposed"],
]);
const AS_OF = new Date("2026-11-29T00:00:00Z");
const NO_FLAG: FlagFacts = {
  declared: false,
  liveRun: false,
  activated: false,
};

function capability(overrides: Partial<Capability> = {}): Capability {
  return {
    file: "docs/domains/knowledge/CAPABILITIES.md",
    domain: "knowledge",
    line: 6,
    id: "kb-check",
    title: "Knowledge health check",
    status: "decided",
    flag: { kind: "flag", name: "kb.health" },
    products: ["kore-local"],
    items: [],
    decidedBy: [],
    environments: new Map(),
    ...overrides,
  };
}

function item(
  number: number,
  labels: string[],
  closed: boolean,
  shippedByMerge = false,
): ItemFacts {
  return { number, labels, closed, shippedByMerge };
}

describe("decidedOf", () => {
  it("is decided by an accepted ADR the capability lists, and not by one it does not", () => {
    expect(decidedOf(capability({ decidedBy: [193] }), [], ADRS)).toBe(true);
    expect(decidedOf(capability({ decidedBy: [190] }), [], ADRS)).toBe(false);
    expect(decidedOf(capability({ decidedBy: [] }), [], ADRS)).toBe(false);
  });

  it("is decided by a closed decision item, and not by an open one", () => {
    const closed = item(2201, ["shape:decision"], true);
    const open = item(2202, ["shape:decision"], false);
    expect(decidedOf(capability(), [closed], ADRS)).toBe(true);
    expect(decidedOf(capability(), [open], ADRS)).toBe(false);
  });
});

describe("factsOf", () => {
  it("passes the as-of time as the accept time of a decided-by ADR, and nothing otherwise", () => {
    expect(
      factsOf(capability({ decidedBy: [193] }), [], ADRS, NO_FLAG, AS_OF)
        .acceptedAdrs,
    ).toEqual([AS_OF]);
    expect(
      factsOf(capability({ decidedBy: [190] }), [], ADRS, NO_FLAG, AS_OF)
        .acceptedAdrs,
    ).toEqual([]);
  });

  it("passes a closed decision item as done, and leaves an open one out", () => {
    const items = [
      item(2201, ["shape:decision"], true),
      item(2202, ["shape:decision"], false),
    ];
    expect(factsOf(capability(), items, ADRS, NO_FLAG, AS_OF).items).toEqual([
      { role: "decision", number: 2201, doneAt: AS_OF },
    ]);
  });

  it("passes a contract item as done only when it shipped by merge", () => {
    const items = [
      item(2210, ["shape:contract"], true, true),
      item(2211, ["shape:contract"], true, false),
    ];
    expect(factsOf(capability(), items, ADRS, NO_FLAG, AS_OF).items).toEqual([
      { role: "contract", number: 2210, doneAt: AS_OF },
      { role: "contract", number: 2211, doneAt: undefined },
    ]);
  });

  it("passes an implementation item the same way, and ignores an item with no shape label", () => {
    const items = [
      item(2220, ["shape:impl"], true, true),
      item(2221, ["shape:impl"], false, false),
      item(2222, ["bug"], true, true),
    ];
    expect(factsOf(capability(), items, ADRS, NO_FLAG, AS_OF).items).toEqual([
      { role: "implementation", number: 2220, doneAt: AS_OF },
      { role: "implementation", number: 2221, doneAt: undefined },
    ]);
  });
});

describe("factsOf for the flag", () => {
  it("passes a vps live run as a kore-vps proof for a flag capability", () => {
    expect(
      factsOf(capability(), [], ADRS, { ...NO_FLAG, liveRun: true }, AS_OF)
        .proofs,
    ).toEqual([{ environment: "kore-vps", at: AS_OF }]);
    expect(factsOf(capability(), [], ADRS, NO_FLAG, AS_OF).proofs).toEqual([]);
  });

  it("passes an activation in vps as a kore-vps activation for a flag capability", () => {
    expect(
      factsOf(capability(), [], ADRS, { ...NO_FLAG, activated: true }, AS_OF)
        .activations,
    ).toEqual([{ environment: "kore-vps", at: AS_OF }]);
  });

  it("gives a flag: none capability no proof and no activation, whatever the flag facts say", () => {
    const none = capability({
      flag: { kind: "none", reason: "no-behaviour-change" },
    });
    const everything: FlagFacts = {
      declared: true,
      liveRun: true,
      activated: true,
    };
    const facts = factsOf(none, [], ADRS, everything, AS_OF);
    expect(facts.proofs).toEqual([]);
    expect(facts.activations).toEqual([]);
  });
});
