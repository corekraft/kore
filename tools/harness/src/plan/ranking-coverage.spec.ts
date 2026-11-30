// The pre-fill rule and its coverage check (#2613): each capability that serves exactly one ranked cross-domain product takes that product's value and time-criticality. prefillRanking adds those entries to a ranking, as #2601 pre-filled the first one, and rankingCoverageFindings reports each single-product capability whose entry is missing or differs, so kb-check fails a charter PR that adds one without its entry. The capability records and the ranking are built here, so this spec tests only the rule (ADR 0098).
// Docs: infra/plans/18-product-lanes.md (Step 6), ADR 0190

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  prefillRanking,
  rankingCoverageFindings,
  singleProductRank,
  type RankedCapability,
} from "./ranking-coverage.js";
import {
  RANKING_PATH,
  productRank,
  type Rank,
  type Ranking,
} from "./ranking.js";

vi.mock("./ranking.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ranking.js")>()),
  productRank: vi.fn(),
}));

beforeEach(() => {
  // Each test's ranking answers for its own products, as the real lookup would.
  vi.mocked(productRank).mockImplementation((ranking, product) =>
    ranking.products.get(product),
  );
});

const URGENT_13: Rank = { value: 13, timeCriticality: "urgent" };
const NORMAL_2: Rank = { value: 2, timeCriticality: "normal" };
const NORMAL_5: Rank = { value: 5, timeCriticality: "normal" };

/** Two ranked products and one capability with its own entry, which the rule leaves as it is. */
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

describe("singleProductRank: the one ranked product a capability serves", () => {
  it("returns that product and its rank when the capability serves exactly one ranked product", () => {
    expect(
      singleProductRank(capability("x", ["suborgs", "ship-an-app"]), RANKING),
    ).toEqual({ product: "ship-an-app", rank: URGENT_13 });
  });

  it("returns nothing when the capability serves several ranked products, so it inherits per product", () => {
    expect(
      singleProductRank(
        capability("x", ["ship-an-app", "suborg-sandbox"]),
        RANKING,
      ),
    ).toBeUndefined();
  });

  it("returns nothing when the capability serves no ranked product", () => {
    expect(
      singleProductRank(capability("x", ["suborgs"]), RANKING),
    ).toBeUndefined();
  });
});

describe("prefillRanking: a single-product capability takes its product's rank", () => {
  it("adds the entry of a single-product capability that has none, with its product's value and time-criticality", () => {
    const filled = prefillRanking(
      [capability("node-registry-ca-trust", ["ship-an-app", "suborgs"])],
      RANKING,
    );

    expect(filled.capabilities.get("node-registry-ca-trust")).toEqual(
      URGENT_13,
    );
  });

  it("keeps an entry the ranking already holds, even one that differs from its product's rank", () => {
    const filled = prefillRanking(
      [capability("app-flag-state", ["ship-an-app"])],
      RANKING,
    );

    expect(filled.capabilities.get("app-flag-state")).toEqual(URGENT_13);
    expect(filled.capabilities.size).toBe(1);
  });

  it("adds no entry for a capability that serves several ranked products, or none", () => {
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
    const filled = prefillRanking(
      [capability("owner-grants", ["suborg-sandbox"])],
      RANKING,
    );

    expect(filled.products).toBe(RANKING.products);
    expect(filled.capabilities.get("owner-grants")).toEqual(NORMAL_2);
  });
});

describe("rankingCoverageFindings: a single-product capability needs its entry", () => {
  it("reports nothing when every single-product capability carries its product's rank", () => {
    const capabilities = [
      capability("app-flag-state", ["ship-an-app"]),
      capability("owner-grants", ["suborg-sandbox", "suborgs"]),
      capability("ambient", ["suborg-sandbox"]),
    ];
    const ranking: Ranking = {
      ...RANKING,
      capabilities: new Map([
        ["app-flag-state", URGENT_13],
        ["owner-grants", NORMAL_2],
        ["ambient", NORMAL_2],
      ]),
    };

    expect(rankingCoverageFindings(capabilities, ranking)).toEqual([]);
  });
});

describe("rankingCoverageFindings: a finding names the charter line and the entry to add", () => {
  it("reports a single-product capability with no entry at the line it is declared on, naming the entry to add", () => {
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

  it("reports an entry that differs from its one ranked product's rank", () => {
    const findings = rankingCoverageFindings(
      [capability("app-flag-state", ["suborg-sandbox"])],
      RANKING,
    );

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toBe(
      "capability app-flag-state serves one ranked product, suborg-sandbox, but its entry in docs/domains/ranking.yaml differs from that product's rank",
    );
    expect(findings[0]?.fix).toBe(
      `set "app-flag-state" in capabilities of ${RANKING_PATH} to { "value": 2, "timeCriticality": "normal" }, the product's rank`,
    );
  });

  it("reports nothing for a capability serving several ranked products, with or without an entry", () => {
    const capabilities = [
      capability("shared", ["ship-an-app", "suborg-sandbox"]),
    ];

    expect(rankingCoverageFindings(capabilities, RANKING)).toEqual([]);
    const withEntry: Ranking = {
      ...RANKING,
      capabilities: new Map([["shared", NORMAL_5]]),
    };
    expect(rankingCoverageFindings(capabilities, withEntry)).toEqual([]);
  });

  it("finds nothing once the ranking is pre-filled from the same capabilities", () => {
    const capabilities = [
      capability("node-registry-ca-trust", ["ship-an-app"]),
      capability("owner-grants", ["suborg-sandbox"]),
    ];

    expect(rankingCoverageFindings(capabilities, RANKING)).toHaveLength(2);
    const filled = prefillRanking(capabilities, RANKING);
    expect(rankingCoverageFindings(capabilities, filled)).toEqual([]);
  });
});
