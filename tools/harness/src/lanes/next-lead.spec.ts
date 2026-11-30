import { describe, expect, it } from "vitest";
import {
  FACTORY_LANE,
  LEAD_LOAD_LIMIT,
  leadTerminalOf,
  proposeLead,
  spaceOf,
  type LeadInput,
} from "./next-lead.js";

/** A proposal input with every product free, saved and the host idle; a test overrides what it names. */
const base = (extra: Partial<LeadInput> = {}): LeadInput => ({
  lanes: ["product-backup", "product-portal"],
  leads: new Set(),
  spaces: new Set(["product-backup", "product-portal"]),
  load: 1,
  topics: new Map(),
  productLeads: new Set(),
  ...extra,
});

describe("proposeLead: which product starts", () => {
  it("names one product to start in the lanes-ready order, its space named", () => {
    const { start } = proposeLead(base());
    expect(start).toEqual({
      next: "start",
      lane: "product-backup",
      space: "~/lanes/spaces/lane-product-backup",
    });
  });

  it("names at most one start per pass, even with many products ready", () => {
    const { start } = proposeLead(
      base({
        lanes: ["product-a", "product-b", "product-c"],
        spaces: new Set(["product-a", "product-b", "product-c"]),
      }),
    );
    expect(start).toMatchObject({ next: "start", lane: "product-a" });
    expect(JSON.stringify(start)).not.toContain("product-b");
  });

  it("keeps the given computed-priority order among products that are not first", () => {
    const { start } = proposeLead(
      base({
        lanes: ["product-c", "product-a", "product-b"],
        spaces: new Set(["product-c"]),
      }),
    );
    expect(start).toMatchObject({ next: "start", lane: "product-c" });
  });

  it("skips a product that already has a live lead and names the next one", () => {
    const { start } = proposeLead(base({ leads: new Set(["product-backup"]) }));
    expect(start).toMatchObject({ next: "start", lane: "product-portal" });
  });

  it("says none when no product has ready work", () => {
    const { start } = proposeLead(base({ lanes: [] }));
    expect(start).toEqual({
      next: "none",
      reason: "no product has ready work",
    });
  });

  it("says none when every product with ready work has a lead", () => {
    const { start } = proposeLead(
      base({
        lanes: ["product-backup"],
        leads: new Set(["product-backup"]),
      }),
    );
    expect(start).toEqual({
      next: "none",
      reason: "every product with ready work has a lead",
    });
  });
});

describe("proposeLead: the top product and the factory go first", () => {
  it("puts the top product's lane ahead of a product ranked above it in the order", () => {
    const { start } = proposeLead(
      base({
        lanes: ["product-backup", "product-top"],
        top: "product-top",
        spaces: new Set(["product-backup", "product-top"]),
      }),
    );
    expect(start).toMatchObject({ next: "start", lane: "product-top" });
  });

  it("keeps the given order between the top product and the factory when both are ready", () => {
    const { start } = proposeLead(
      base({
        lanes: [FACTORY_LANE, "product-backup", "product-top"],
        top: "product-top",
        spaces: new Set([FACTORY_LANE, "product-backup", "product-top"]),
      }),
    );
    expect(start).toMatchObject({ next: "start", lane: FACTORY_LANE });
  });

  it("starts the factory when the top product has no ready work", () => {
    const { start } = proposeLead(
      base({
        lanes: ["product-backup", FACTORY_LANE],
        top: "product-top",
        spaces: new Set(["product-backup", FACTORY_LANE]),
      }),
    );
    expect(start).toMatchObject({ next: "start", lane: FACTORY_LANE });
  });
});

describe("proposeLead: load and saved spaces", () => {
  it("waits, and starts nothing, when the 1-minute load is 8 or more", () => {
    const { start } = proposeLead(base({ load: LEAD_LOAD_LIMIT }));
    expect(start).toEqual({
      next: "wait",
      lane: "product-backup",
      load: LEAD_LOAD_LIMIT,
    });
  });

  it("starts just under the load limit", () => {
    const { start } = proposeLead(base({ load: LEAD_LOAD_LIMIT - 0.01 }));
    expect(start).toMatchObject({ next: "start", lane: "product-backup" });
  });

  it("waits when the host reports no load, so the check fails closed", () => {
    const { start } = proposeLead(base({ load: Number.POSITIVE_INFINITY }));
    expect(start).toMatchObject({ next: "wait", lane: "product-backup" });
  });

  it("names a missing space and starts nothing", () => {
    const { start } = proposeLead(base({ spaces: new Set() }));
    expect(start).toEqual({
      next: "space",
      lane: "product-backup",
      space: "~/lanes/spaces/lane-product-backup",
    });
  });

  it("does not skip a product with no saved space to a later one", () => {
    const { start } = proposeLead(
      base({ spaces: new Set(["product-portal"]) }),
    );
    expect(start).toMatchObject({ next: "space", lane: "product-backup" });
  });
});

describe("proposeLead: the topic lanes to stop", () => {
  it("names a running topic lane once every item it held is picked up by a product", () => {
    const { stop } = proposeLead(
      base({ topics: new Map([["plan18-graph", 0]]) }),
    );
    expect(stop).toEqual(["plan18-graph"]);
  });

  it("does not stop a topic lane that still holds an unpicked item", () => {
    const { stop } = proposeLead(
      base({ topics: new Map([["plan18-graph", 1]]) }),
    );
    expect(stop).toEqual([]);
  });

  it("stops only the topic lanes with nothing unpicked, sorted by name", () => {
    const { stop } = proposeLead(
      base({
        topics: new Map([
          ["plan18-measure", 0],
          ["plan18-graph", 0],
          ["plan18-domains", 2],
        ]),
      }),
    );
    expect(stop).toEqual(["plan18-graph", "plan18-measure"]);
  });

  it("stops a topic lane whatever the load, since stopping is not a start", () => {
    const { stop, start } = proposeLead(
      base({ load: 12, topics: new Map([["plan18-graph", 0]]) }),
    );
    expect(stop).toEqual(["plan18-graph"]);
    expect(start).toMatchObject({ next: "wait" });
  });
});

describe("proposeLead: the product leads to stop", () => {
  it("names a running product lead whose product has no ready work left", () => {
    const { stopLeads } = proposeLead(
      base({
        lanes: ["product-backup"],
        productLeads: new Set(["product-backup", "product-old"]),
      }),
    );
    expect(stopLeads).toEqual(["product-old"]);
  });

  it("does not name a running product lead whose product still has ready work", () => {
    const { stopLeads } = proposeLead(
      base({
        lanes: ["product-backup"],
        productLeads: new Set(["product-backup"]),
      }),
    );
    expect(stopLeads).toEqual([]);
  });

  it("names every such lead, sorted by name, and none when no product lead runs", () => {
    const { stopLeads } = proposeLead(
      base({
        lanes: ["product-backup"],
        productLeads: new Set(["product-zeta", "product-alpha"]),
      }),
    );
    expect(stopLeads).toEqual(["product-alpha", "product-zeta"]);
    expect(proposeLead(base()).stopLeads).toEqual([]);
  });

  it("leaves the start and the topic stops as they were: a stop is not a start", () => {
    const { start, stop, stopLeads } = proposeLead(
      base({
        lanes: ["product-backup"],
        leads: new Set(),
        productLeads: new Set(["product-old"]),
        topics: new Map([["plan18-graph", 0]]),
      }),
    );
    expect(start).toMatchObject({ next: "start", lane: "product-backup" });
    expect(stop).toEqual(["plan18-graph"]);
    expect(stopLeads).toEqual(["product-old"]);
  });
});

describe("lead names", () => {
  it("names a lane's lead terminal and its saved space the way relaunch.sh does", () => {
    expect(leadTerminalOf("product-backup")).toBe("lane-product-backup");
    expect(spaceOf("product-backup")).toBe(
      "~/lanes/spaces/lane-product-backup",
    );
  });
});
