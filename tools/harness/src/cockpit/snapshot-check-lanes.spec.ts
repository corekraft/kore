import { describe, expect, it } from "vitest";
import { checkSnapshot } from "./snapshot-check.js";

const SNAPSHOT = {
  schemaVersion: 1,
  observedAt: "2026-12-16T09:00:00Z",
  generatedAt: "2026-12-16T09:00:00Z",
  services: [{ name: "demo", ideas: [], features: [], uptime: {} }],
  plans: [
    {
      service: "demo",
      purpose: "Show the demo cockpit.",
      source: { file: "infra/plans/demo.md", version: "0123456789ab" },
      steps: [
        {
          alias: "step-0",
          title: "Add the probe",
          state: "done",
          blockedCause: null,
          replaces: null,
          subjectKey: "demo:planstep:step-0",
          lastChange: null,
          link: null,
          proofLink: null,
        },
      ],
    },
  ],
  changes: [],
};

type Doc = Record<string, unknown>;

function snapshotWith(edit: (snapshot: Doc) => void): string {
  const snapshot = structuredClone(SNAPSHOT) as Doc;
  edit(snapshot);
  return JSON.stringify(snapshot);
}

const PRODUCT = [
  '{"slug":"flagger","name":"Flagger","domains":["factory","kore-api"],"lane":',
  '{"working":3,"blocked":1,"spendTodayUsd":6,"asOf":"2026-12-16T08:55:00Z",',
  '"domains":[{"domain":"factory","spendTodayUsd":5,"capabilities":[{"id":"factory/x",',
  '"spendTodayUsd":5,"agents":[{"name":"a1","state":"working"},',
  '{"name":"a2","state":"blocked"}]}]},{"domain":"kore-api","spendTodayUsd":null,',
  '"capabilities":[{"id":"kore-api/y","spendTodayUsd":null,',
  '"agents":[{"name":"a3","state":"working"}]}]}],',
  '"unassigned":{"spendTodayUsd":1,"agents":[{"name":"a4","state":"working"}]}}}',
].join("");

function withProduct(product: string): string {
  return snapshotWith((snapshot) => {
    snapshot["products"] = [JSON.parse(product)];
  });
}

describe("checkSnapshot applies the capabilities of each product lane", () => {
  it("accepts a lane with domains, capabilities, agents and an unassigned group", () => {
    expect(checkSnapshot(withProduct(PRODUCT))).toEqual([]);
  });

  it("accepts a lane that has no domains and no unassigned group", () => {
    const product = JSON.parse(PRODUCT) as { lane: Doc };
    delete product.lane["domains"];
    delete product.lane["unassigned"];

    expect(checkSnapshot(withProduct(JSON.stringify(product)))).toEqual([]);
  });

  it("refuses an agent name that holds a private path and names its path", () => {
    expect(
      checkSnapshot(withProduct(PRODUCT.replace('"a1"', '"/home/agent/x"'))),
    ).toEqual([
      "$.products[0].lane.domains[0].capabilities[0].agents[0].name does not match ^(?![A-Za-z0-9._-]*(ghp_|github_pat_|[0-9a-f]{20}))[A-Za-z0-9][A-Za-z0-9._-]*$.",
    ]);
  });

  it("refuses a capability id that is not <domain>/<slug> and names its path", () => {
    expect(
      checkSnapshot(withProduct(PRODUCT.replace('"factory/x"', '"factory"'))),
    ).toEqual([
      "$.products[0].lane.domains[0].capabilities[0].id does not match ^(?![a-z0-9/-]*(ghp_|github_pat_|[0-9a-f]{20}))[a-z][a-z0-9-]{0,39}/[a-z][a-z0-9-]{0,39}$.",
    ]);
  });

  it("refuses an agent name with a run of 20 hex characters and names its path", () => {
    expect(
      checkSnapshot(
        withProduct(PRODUCT.replace('"a1"', '"0123456789abcdef0123"')),
      ),
    ).toEqual([
      "$.products[0].lane.domains[0].capabilities[0].agents[0].name does not match ^(?![A-Za-z0-9._-]*(ghp_|github_pat_|[0-9a-f]{20}))[A-Za-z0-9][A-Za-z0-9._-]*$.",
    ]);
  });
});
