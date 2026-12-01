// The per-PR ranking check (#2613) over a charter tree read through the real loader: a charter PR that adds a capability serving one ranked product fails until the ranking file carries its entry, and the failure names the charter line and the entry to add. kb-check runs this check in full.yml static-checks, dispatched once per landing by harness queue merge, so the PR fails before it lands (integration tests run real domains together, ADR 0098).
// Docs: infra/plans/18-product-lanes.md (Step 6), ADR 0190

import { describe, expect, it } from "vitest";
import { readDomainDocuments, type TreeDeps } from "../../src/kb/index.js";
import {
  RANKING_PATH,
  parseRanking,
  prefillRanking,
  rankingCoverage,
  rankingText,
} from "../../src/plan/index.js";

const CAPABILITIES = "docs/domains/host-node/CAPABILITIES.md";
const RANKING_HEAD = `{
  "products":
    {
      "ship-an-app": { "value": 13, "timeCriticality": "urgent" },
      "suborg-sandbox": { "value": 2, "timeCriticality": "normal" }
    },
  "capabilities":
    {
`;
const RANKING_TAIL = `    }
}
`;

/** A capabilities file that declares one capability, serving the products given. */
function charterWith(products: string): string {
  return `---
status: active
summary: The host and node capabilities, for this check's fixture.
last-verified: 2026-11-30
capabilities:
  [
    {
      id: node-registry-ca-trust,
      title: "Nodes trust the registry's certificate authority",
      status: decided,
      flag: node-registry-ca-trust,
      products: [${products}],
      items: [],
      decided-by: [],
      environments: {},
    },
  ]
---

# Host and node capabilities
`;
}

/** A tree of the given documents, read as kb-check reads a tree: each path by name, null when absent. */
function treeOf(docs: Record<string, string>): TreeDeps {
  return {
    files: () => Object.keys(docs),
    read: (path) => docs[path] ?? null,
  };
}

describe("rankingCoverage: a charter that adds a single-product capability", () => {
  it("fails the check, at the line the capability is declared on, when the ranking file has no entry for it", () => {
    const findings = rankingCoverage(
      treeOf({
        [CAPABILITIES]: charterWith("ship-an-app"),
        [RANKING_PATH]: `${RANKING_HEAD}${RANKING_TAIL}`,
      }),
    );

    expect(findings).toEqual([
      {
        file: CAPABILITIES,
        line: 5,
        message:
          "capability node-registry-ca-trust serves one ranked product, ship-an-app, and has no entry in docs/domains/ranking.yaml",
        fix: `add "node-registry-ca-trust": { "value": 13, "timeCriticality": "urgent" } to capabilities in ${RANKING_PATH}`,
      },
    ]);
  });

  it("passes once the ranking file carries the entry its one product gives", () => {
    const findings = rankingCoverage(
      treeOf({
        [CAPABILITIES]: charterWith("ship-an-app"),
        [RANKING_PATH]: `${RANKING_HEAD}      "node-registry-ca-trust": { "value": 13, "timeCriticality": "urgent" }
${RANKING_TAIL}`,
      }),
    );

    expect(findings).toEqual([]);
  });

  it("passes a capability serving several ranked products, which inherits per product and needs no entry", () => {
    const findings = rankingCoverage(
      treeOf({
        [CAPABILITIES]: charterWith("ship-an-app, suborg-sandbox"),
        [RANKING_PATH]: `${RANKING_HEAD}${RANKING_TAIL}`,
      }),
    );

    expect(findings).toEqual([]);
  });

  it("reports a ranking file that does not parse as one finding that names the file, not a crash", () => {
    const findings = rankingCoverage(
      treeOf({
        [CAPABILITIES]: charterWith("ship-an-app"),
        [RANKING_PATH]: '{ "products": [ }',
      }),
    );

    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ file: RANKING_PATH, line: 1 });
    expect(findings[0]?.message).toMatch(
      /ranking docs\/domains\/ranking\.yaml is not JSON-compatible YAML/,
    );
  });

  it("checks nothing when the repository has no ranking file yet, the fallback to bd priority", () => {
    const findings = rankingCoverage(
      treeOf({ [CAPABILITIES]: charterWith("ship-an-app") }),
    );

    expect(findings).toEqual([]);
  });
});

describe("the pre-fill and the check agree on a charter (#2613)", () => {
  it("passes once the charter's entry is pre-filled through the rule and written as the ranking file", () => {
    const before = treeOf({
      [CAPABILITIES]: charterWith("ship-an-app"),
      [RANKING_PATH]: `${RANKING_HEAD}${RANKING_TAIL}`,
    });
    expect(rankingCoverage(before)).toHaveLength(1);

    const ranking = parseRanking(
      `${RANKING_HEAD}${RANKING_TAIL}`,
      RANKING_PATH,
    );
    const filled = prefillRanking(
      readDomainDocuments(before).capabilities,
      ranking,
    );
    const after = treeOf({
      [CAPABILITIES]: charterWith("ship-an-app"),
      [RANKING_PATH]: rankingText(filled),
    });

    expect(filled.capabilities.get("node-registry-ca-trust")).toEqual({
      value: 13,
      timeCriticality: "urgent",
    });
    expect(rankingCoverage(after)).toEqual([]);
  });

  it("passes an owner's override of a single-product capability's value, since the check reads only a missing entry", () => {
    const override = `${RANKING_HEAD}      "node-registry-ca-trust": { "value": 2, "timeCriticality": "normal" }
${RANKING_TAIL}`;

    expect(
      rankingCoverage(
        treeOf({
          [CAPABILITIES]: charterWith("ship-an-app"),
          [RANKING_PATH]: override,
        }),
      ),
    ).toEqual([]);
  });
});
