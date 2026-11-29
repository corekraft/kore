import { beforeEach, describe, expect, it, vi } from "vitest";
import { longestChain } from "../plan/index.js";
import type { GraphEdge, Rank, Ranking } from "../plan/index.js";
import {
  EXPEDITE_GATE,
  classOf,
  criticalChainOf,
  scoreOf,
  topProductOf,
  weightOf,
} from "./priority.js";

// The longest-chain walk is the critical-path rule's own unit (ADR 0098): the spec fixes what it
// returns and checks what the priority step passes to it.
vi.mock("../plan/index.js", () => ({ longestChain: vi.fn() }));

/** A ranking of the given products; a product with no time-criticality is normal. */
const ranking = (
  products: Record<
    string,
    { value: Rank["value"]; timeCriticality?: Rank["timeCriticality"] }
  >,
): Ranking => {
  const ranks = new Map<string, Rank>();
  for (const [slug, rank] of Object.entries(products)) {
    ranks.set(slug, {
      value: rank.value,
      timeCriticality: rank.timeCriticality ?? "normal",
    });
  }
  return { products: ranks, capabilities: new Map() };
};

const edge = (
  blocker: number,
  blocked: number,
  hotFile = false,
): GraphEdge => ({
  blocker,
  blocked,
  kind: "needed-to-build",
  hotFile,
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe("weightOf: value times time-criticality", () => {
  it("weighs a normal rank at its value", () => {
    expect(weightOf({ value: 5, timeCriticality: "normal" })).toBe(5);
  });

  it("doubles an urgent rank, so it weighs twice its value", () => {
    expect(weightOf({ value: 13, timeCriticality: "urgent" })).toBe(26);
  });
});

describe("topProductOf: the ranked product on top", () => {
  it("names the ranked product with the highest weight", () => {
    expect(
      topProductOf(
        ranking({
          "names-on-vps": { value: 5 },
          "rebuild-the-box": { value: 8 },
          "ship-an-app": { value: 13, timeCriticality: "urgent" },
        }),
      ),
    ).toBe("ship-an-app");
  });

  it("breaks a tie in weight by the slug that sorts first", () => {
    expect(
      topProductOf(
        ranking({
          "names-on-vps": { value: 5 },
          "host-maintenance": { value: 5 },
        }),
      ),
    ).toBe("host-maintenance");
  });

  it("names no product when nothing is ranked", () => {
    expect(topProductOf(ranking({}))).toBeUndefined();
  });
});

describe("scoreOf: the value of what an item unblocks", () => {
  it("sums the weight of each ranked product among the dependents, counting a product once", () => {
    const score = scoreOf(
      new Set([2, 3, 4]),
      ranking({
        "ship-an-app": { value: 13, timeCriticality: "urgent" },
        "names-on-vps": { value: 5 },
      }),
      new Map([
        [2, "ship-an-app"],
        [3, "ship-an-app"],
        [4, "names-on-vps"],
      ]),
    );
    expect(score).toBe(26 + 5);
  });

  it("leaves out a dependent whose product is unranked or unlabelled", () => {
    const score = scoreOf(
      new Set([5, 6]),
      ranking({ "names-on-vps": { value: 5 } }),
      new Map([[5, "a-domain-product"]]),
    );
    expect(score).toBe(0);
  });

  it("scores nothing when no item depends on this one", () => {
    expect(
      scoreOf(new Set(), ranking({ "names-on-vps": { value: 5 } }), new Map()),
    ).toBe(0);
  });
});

describe("criticalChainOf: the top product's critical chain", () => {
  it("names no chain when no product is ranked, and walks nothing", () => {
    const chain = criticalChainOf({
      ranking: ranking({}),
      edges: [],
      products: new Map(),
      open: new Set([1]),
    });
    expect(chain.size).toBe(0);
    expect(longestChain).not.toHaveBeenCalled();
  });

  it("walks the top product's open tickets only, and returns the chain the walk finds", () => {
    vi.mocked(longestChain).mockReturnValue([1, 2, 3]);
    const chain = criticalChainOf({
      ranking: ranking({ "ship-an-app": { value: 13 } }),
      edges: [edge(1, 2), edge(2, 3), edge(4, 3)],
      products: new Map([
        [1, "ship-an-app"],
        [2, "ship-an-app"],
        [3, "ship-an-app"],
        [4, "names-on-vps"],
      ]),
      open: new Set([1, 2, 3, 4]),
    });
    expect([...chain]).toEqual([1, 2, 3]);
    expect(longestChain).toHaveBeenCalledWith(
      new Set([1, 2, 3]),
      new Map([
        [1, [2]],
        [2, [3]],
        [3, []],
      ]),
    );
  });

  it("drops a hot-file link before the walk, since a shared file is not a dependency", () => {
    vi.mocked(longestChain).mockReturnValue([1]);
    criticalChainOf({
      ranking: ranking({ "ship-an-app": { value: 13 } }),
      edges: [edge(1, 2, true)],
      products: new Map([
        [1, "ship-an-app"],
        [2, "ship-an-app"],
      ]),
      open: new Set([1, 2]),
    });
    expect(longestChain).toHaveBeenCalledWith(
      new Set([1, 2]),
      new Map([
        [1, []],
        [2, []],
      ]),
    );
  });

  it("names no chain when the links hold a loop, since the walk finds no longest chain", () => {
    vi.mocked(longestChain).mockReturnValue(undefined);
    const chain = criticalChainOf({
      ranking: ranking({ "ship-an-app": { value: 13 } }),
      edges: [edge(1, 2), edge(2, 1)],
      products: new Map([
        [1, "ship-an-app"],
        [2, "ship-an-app"],
      ]),
      open: new Set([1, 2]),
    });
    expect(chain.size).toBe(0);
  });
});

describe("classOf: expedite or standard", () => {
  it("is expedite for an item on the top product's critical chain", () => {
    expect(classOf(0, true)).toBe("expedite");
  });

  it(`is expedite for an item that gates ${EXPEDITE_GATE} or more others`, () => {
    expect(classOf(EXPEDITE_GATE, false)).toBe("expedite");
  });

  it("is standard for an item that is off the chain and gates fewer than the gate", () => {
    expect(classOf(EXPEDITE_GATE - 1, false)).toBe("standard");
  });
});
