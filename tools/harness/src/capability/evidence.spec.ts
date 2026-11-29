// The evidence each rung of a capability's ladder rests on, read from its decision, contract, implementation and flag facts (ADR 0193, #2281).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { describe, expect, it } from "vitest";
import type { Capability } from "../kb/index.js";
import { rungEvidence, type FlagFacts, type ItemFacts } from "./evidence.js";

const NO_FLAG: FlagFacts = {
  declared: false,
  liveRun: false,
  activated: false,
};
const ADRS: ReadonlyMap<number, string> = new Map([
  [193, "accepted"],
  [190, "superseded"],
]);

/** A capability guarded by the named flag, deciding nothing yet unless the test says so. */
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

const item = (
  number: number,
  labels: string[],
  facts: Partial<Omit<ItemFacts, "number" | "labels">> = {},
): ItemFacts => ({
  number,
  labels,
  closed: false,
  shippedByMerge: false,
  ...facts,
});

describe("decided", () => {
  it("is evidenced by an accepted ADR the capability names, and not by a superseded one", () => {
    expect(
      rungEvidence(capability({ decidedBy: [193] }), [], ADRS, NO_FLAG).decided,
    ).toBe(true);
    expect(
      rungEvidence(capability({ decidedBy: [190] }), [], ADRS, NO_FLAG).decided,
    ).toBe(false);
  });

  it("is evidenced by a closed decision item, and not by an open one", () => {
    const closed = item(2200, ["shape:decision"], { closed: true });
    const open = item(2201, ["shape:decision"]);
    expect(
      rungEvidence(capability({ items: [2200] }), [closed], ADRS, NO_FLAG)
        .decided,
    ).toBe(true);
    expect(
      rungEvidence(capability({ items: [2201] }), [open], ADRS, NO_FLAG)
        .decided,
    ).toBe(false);
  });

  it("is not evidenced by a closed item that is not a decision", () => {
    const impl = item(2202, ["shape:impl"], {
      closed: true,
      shippedByMerge: true,
    });
    expect(
      rungEvidence(capability({ items: [2202] }), [impl], ADRS, NO_FLAG)
        .decided,
    ).toBe(false);
  });
});

describe("contract", () => {
  it("holds when every shape:contract item shipped by a merged pull request, and there is at least one", () => {
    const contract = item(2210, ["shape:contract"], {
      closed: true,
      shippedByMerge: true,
    });
    const open = item(2211, ["shape:contract"]);
    const decision = item(2212, ["shape:decision"], { closed: true });
    expect(
      rungEvidence(
        capability({ items: [2210, 2212] }),
        [contract, decision],
        ADRS,
        NO_FLAG,
      ).contract,
    ).toBe(true);
    expect(
      rungEvidence(
        capability({ items: [2210, 2211] }),
        [contract, open],
        ADRS,
        NO_FLAG,
      ).contract,
    ).toBe(false);
    expect(
      rungEvidence(capability({ items: [2212] }), [decision], ADRS, NO_FLAG)
        .contract,
    ).toBe(false);
  });

  it("does not hold for a contract item closed without a merged pull request", () => {
    const notPlanned = item(2213, ["shape:contract"], { closed: true });
    expect(
      rungEvidence(capability({ items: [2213] }), [notPlanned], ADRS, NO_FLAG)
        .contract,
    ).toBe(false);
  });
});

describe("built", () => {
  it("holds for a flag capability whose flag is declared in code, whatever its items are", () => {
    expect(
      rungEvidence(
        capability({ flag: { kind: "flag", name: "kb.health" } }),
        [],
        ADRS,
        { ...NO_FLAG, declared: true },
      ).built,
    ).toBe(true);
    expect(
      rungEvidence(
        capability({ flag: { kind: "flag", name: "kb.health" } }),
        [],
        ADRS,
        NO_FLAG,
      ).built,
    ).toBe(false);
  });

  it("holds for a flag: none capability only when every shape:impl item shipped by a merged pull request, with at least one", () => {
    const none = capability({
      flag: { kind: "none", reason: "no-behaviour-change" },
    });
    const shipped = item(2220, ["shape:impl"], {
      closed: true,
      shippedByMerge: true,
    });
    const open = item(2221, ["shape:impl"]);
    expect(
      rungEvidence({ ...none, items: [2220] }, [shipped], ADRS, NO_FLAG).built,
    ).toBe(true);
    expect(
      rungEvidence(
        { ...none, items: [2220, 2221] },
        [shipped, open],
        ADRS,
        NO_FLAG,
      ).built,
    ).toBe(false);
    expect(rungEvidence({ ...none, items: [] }, [], ADRS, NO_FLAG).built).toBe(
      false,
    );
  });

  it("does not take a flag: none capability's declared or activated facts, since it has no flag", () => {
    const none = capability({
      flag: { kind: "none", reason: "no-behaviour-change" },
    });
    const everything: FlagFacts = {
      declared: true,
      liveRun: true,
      activated: true,
    };
    const evidence = rungEvidence(none, [], ADRS, everything);
    expect(evidence.built).toBe(false);
    expect(evidence.proven).toBe(false);
    expect(evidence.live).toBe(false);
  });
});

describe("proven and live", () => {
  it("come from a flag's live run and activation in vps, each on its own", () => {
    const flag = capability();
    expect(
      rungEvidence(flag, [], ADRS, { ...NO_FLAG, liveRun: true }),
    ).toMatchObject({ proven: true, live: false });
    expect(
      rungEvidence(flag, [], ADRS, { ...NO_FLAG, activated: true }),
    ).toMatchObject({ proven: false, live: true });
  });
});
