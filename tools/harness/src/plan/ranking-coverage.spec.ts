// The pre-fill and the coverage check (#2613): prefillRanking adds the entry of each single-product capability that has none, as #2601 pre-filled the first one, and rankingCoverageFindings reports each single-product capability with no entry, so kb-check fails a charter PR that adds one without its entry. An entry that differs from its product is an owner's override and is never a finding. singleProductRank is mocked and stubbed per test, so this spec tests only the two steps (ADR 0098).
// Docs: infra/plans/18-product-lanes.md (Step 6), ADR 0190

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  prefillRanking,
  rankingCoverageFindings,
  type RankedCapability,
} from "./ranking-coverage.js";
import { singleProductRank } from "./single-product-rank.js";
import { RANKING_PATH, type Rank, type Ranking } from "./ranking.js";

vi.mock("./single-product-rank.js", () => ({
  singleProductRank: vi.fn(),
}));

const URGENT_13: Rank = { value: 13, timeCriticality: "urgent" };
const NORMAL_2: Rank = { value: 2, timeCriticality: "normal" };
const NORMAL_5: Rank = { value: 5, timeCriticality: "normal" };

/** Two ranked products and one capability with its own entry. */
const RANKING: Ranking = {
  products: new Map([
    ["ship-an-app", URGENT_13],
    ["suborg-sandbox", NORMAL_2],
  ]),
  capabilities: new Map([["app-flag-state", URGENT_13]]),
};

const FILE = "docs/domains/app-flags/CAPABILITIES.md";

/** A capability as the rule reads it: its id, the products it serves and the charter line that declares it. */
function capability(
  id: string,
  products: string[],
  file = FILE,
  line = 6,
): RankedCapability {
  return { id, products, file, line };
}

beforeEach(() => {
  vi.mocked(singleProductRank).mockReset();
});

describe("prefillRanking: a single-product capability with no entry takes its product's rank", () => {
  it("adds the entry with the product's value and time-criticality, asking the rule for the capability's rank", () => {
    const node = capability("node-registry-ca-trust", [
      "ship-an-app",
      "suborgs",
    ]);
    vi.mocked(singleProductRank).mockReturnValueOnce({
      product: "ship-an-app",
      rank: URGENT_13,
    });

    const filled = prefillRanking([node], RANKING);

    expect(singleProductRank).toHaveBeenCalledWith(node, RANKING);
    expect(filled.capabilities.get("node-registry-ca-trust")).toEqual(
      URGENT_13,
    );
  });

  it("keeps an entry the ranking already holds, so an owner's override is never overwritten", () => {
    vi.mocked(singleProductRank).mockReturnValueOnce({
      product: "ship-an-app",
      rank: NORMAL_2,
    });

    const filled = prefillRanking(
      [capability("app-flag-state", ["ship-an-app"])],
      RANKING,
    );

    expect(filled.capabilities.get("app-flag-state")).toEqual(URGENT_13);
    expect(filled.capabilities.size).toBe(1);
  });

  it("adds no entry for a capability the rule leaves unranked", () => {
    vi.mocked(singleProductRank)
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce(undefined);

    const filled = prefillRanking(
      [
        capability("shared", ["ship-an-app", "suborg-sandbox"]),
        capability("unranked", ["suborgs"]),
      ],
      RANKING,
    );

    expect(filled.capabilities.has("shared")).toBe(false);
    expect(filled.capabilities.has("unranked")).toBe(false);
  });

  it("leaves the ranked products as they are", () => {
    vi.mocked(singleProductRank).mockReturnValueOnce({
      product: "suborg-sandbox",
      rank: NORMAL_2,
    });

    const filled = prefillRanking(
      [capability("owner-grants", ["suborg-sandbox"])],
      RANKING,
    );

    expect(filled.products).toBe(RANKING.products);
    expect(filled.capabilities.get("owner-grants")).toEqual(NORMAL_2);
  });
});

describe("rankingCoverageFindings: a single-product capability needs an entry", () => {
  it("reports nothing when every single-product capability has an entry", () => {
    const ranking: Ranking = {
      ...RANKING,
      capabilities: new Map([
        ["app-flag-state", URGENT_13],
        ["owner-grants", NORMAL_2],
        ["ambient", NORMAL_2],
      ]),
    };
    vi.mocked(singleProductRank)
      .mockReturnValueOnce({ product: "ship-an-app", rank: URGENT_13 })
      .mockReturnValueOnce({ product: "suborg-sandbox", rank: NORMAL_2 })
      .mockReturnValueOnce({ product: "suborg-sandbox", rank: NORMAL_2 });

    expect(
      rankingCoverageFindings(
        [
          capability("app-flag-state", ["ship-an-app"]),
          capability("owner-grants", ["suborg-sandbox", "suborgs"]),
          capability("ambient", ["suborg-sandbox"]),
        ],
        ranking,
      ),
    ).toEqual([]);
  });
});

describe("rankingCoverageFindings: a finding names the charter line and the entry to add", () => {
  it("reports a single-product capability with no entry at the line it is declared on, naming the entry to add", () => {
    vi.mocked(singleProductRank).mockReturnValueOnce({
      product: "ship-an-app",
      rank: URGENT_13,
    });

    const findings = rankingCoverageFindings(
      [
        capability(
          "node-registry-ca-trust",
          ["ship-an-app"],
          "docs/domains/host-node/CAPABILITIES.md",
          9,
        ),
      ],
      RANKING,
    );

    expect(findings).toEqual([
      {
        file: "docs/domains/host-node/CAPABILITIES.md",
        line: 9,
        message:
          "capability node-registry-ca-trust serves one ranked product, ship-an-app, and has no entry in docs/domains/ranking.yaml",
        fix: `add "node-registry-ca-trust": { "value": 13, "timeCriticality": "urgent" } to capabilities in ${RANKING_PATH}`,
      },
    ]);
  });

  it("reports nothing for an entry that differs from its product's rank, since that entry is an owner's override", () => {
    const ranking: Ranking = {
      ...RANKING,
      capabilities: new Map([["owner-grants", URGENT_13]]),
    };
    vi.mocked(singleProductRank).mockReturnValueOnce({
      product: "suborg-sandbox",
      rank: NORMAL_2,
    });

    expect(
      rankingCoverageFindings(
        [capability("owner-grants", ["suborg-sandbox"])],
        ranking,
      ),
    ).toEqual([]);
  });

  it("reports nothing for a capability the rule leaves unranked, with or without an entry", () => {
    const withEntry: Ranking = {
      ...RANKING,
      capabilities: new Map([["shared", NORMAL_5]]),
    };
    vi.mocked(singleProductRank)
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce(undefined);

    expect(
      rankingCoverageFindings(
        [capability("shared", ["ship-an-app", "suborg-sandbox"])],
        RANKING,
      ),
    ).toEqual([]);
    expect(
      rankingCoverageFindings(
        [capability("shared", ["ship-an-app", "suborg-sandbox"])],
        withEntry,
      ),
    ).toEqual([]);
  });
});
