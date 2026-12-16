import { describe, expect, it } from "vitest";
import { precheck } from "../../src/judge/index.js";
import type { CommandContext } from "../../src/runtime/index.js";
import {
  FakeRunner,
  type FakeResponse,
  harness,
} from "../../src/testing/index.js";

const REPO = "corekraft/kore";
const BASE = "base0000";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const COMMITTED = "2026-12-10T10:00:00Z";

const LOCAL = "infra/environments/local/environment.yaml";
const VPS = "infra/environments/vps/environment.yaml";
const PROM = "infra/environments/common/values/prometheus.yaml";
const DISK_LAYER = "infra/environments/vps/values/prometheus-disk-alerts.yaml";
const OCI = "infra/environments/vps/values/oci-alerts.yaml";
const CATALOG = "infra/catalog/components.yaml";
const SOURCE = "tools/kore/src/platform/prometheus.ts";

const DISK_FLAG = "prometheus-disk-alerts";
const OCI_FLAG = "oci-alerts-flag";
const OFF = { [DISK_FLAG]: false, [OCI_FLAG]: false };

const catalog = JSON.stringify({
  components: [
    {
      name: "prometheus",
      valuesFlags: { [DISK_LAYER]: DISK_FLAG },
      layersFilteredByValuesFlags: true,
    },
    { name: "oci-registry", valuesFlags: { [OCI]: OCI_FLAG } },
  ],
});

const overlay = (features: object, componentValues: object): string =>
  JSON.stringify({ features, componentValues });

const overlayDiff = (env: string, hunk: string[]): string =>
  [
    `diff --git a/infra/environments/${env}/environment.yaml b/infra/environments/${env}/environment.yaml`,
    `--- a/infra/environments/${env}/environment.yaml`,
    `+++ b/infra/environments/${env}/environment.yaml`,
    "@@ -1,3 +1,3 @@",
    ...hunk,
  ].join("\n");

const sourceDiff = (line: string): string =>
  [
    `diff --git a/${SOURCE} b/${SOURCE}`,
    `--- a/${SOURCE}`,
    `+++ b/${SOURCE}`,
    "@@ -1 +1 @@",
    `+${line}`,
  ].join("\n");

const readsDisk = sourceDiff(`  return features["${DISK_FLAG}"] === true;`);
const readsOci = sourceDiff(`  return features["${OCI_FLAG}"] === true;`);
const addsDiskLayer = overlayDiff("vps", [
  '   "componentValues": {',
  `+      "prometheus": ["${PROM}", "${DISK_LAYER}"],`,
  "   }",
]);
const addsOciLayer = overlayDiff("vps", [
  '   "componentValues": {',
  `+      "oci-registry": ["${OCI}"],`,
  "   }",
]);

interface Scenario {
  diff: string;
  judgeLayers: boolean;
  headVps: string;
}

function responses(scenario: Scenario): FakeResponse[] {
  const served: Record<string, string> = {
    [`repos/${REPO}/contents/infra/environments?ref=${BASE}`]: "local\nvps\n",
    [`repos/${REPO}/contents/infra/environments/local?ref=${BASE}`]: `${LOCAL}\n`,
    [`repos/${REPO}/contents/infra/environments/vps?ref=${BASE}`]: `${VPS}\n`,
    [`repos/${REPO}/contents/${LOCAL}?ref=${BASE}`]: overlay(
      { "judge-overlay-layers": scenario.judgeLayers, ...OFF },
      {},
    ),
    [`repos/${REPO}/contents/${VPS}?ref=${BASE}`]: overlay(OFF, {
      prometheus: [PROM],
    }),
    [`repos/${REPO}/contents/${VPS}?ref=${HEAD}`]: scenario.headVps,
    [`repos/${REPO}/contents/${CATALOG}?ref=${BASE}`]: catalog,
  };
  return [
    {
      match: (_command, args) =>
        args[0] === "api" && args.some((a) => a.endsWith("/comments")),
      result: { stdout: "[[]]" },
    },
    {
      match: (_command, args) => args[1] === "view" && args[2] === "42",
      result: {
        stdout: JSON.stringify({
          body: "Safety pattern: feature-flagged",
          baseRefOid: BASE,
          headRefOid: HEAD,
          commits: [{ committedDate: COMMITTED }],
        }),
      },
    },
    {
      match: (_command, args) => args[1] === "diff",
      result: { stdout: scenario.diff },
    },
    {
      match: (_command, args) =>
        args.some((a) => a.includes("/compare/")) && args.includes("--jq"),
      result: { stdout: `${BASE}\n` },
    },
    {
      match: (_command, args) => args.some((a) => a.includes("/compare/")),
      result: {
        stdout: JSON.stringify({
          behind_by: 0,
          merge_base_commit: { sha: BASE },
        }),
      },
    },
    ...Object.entries(served).map(([url, stdout]) => ({
      match: (_command: string, args: readonly string[]) => args.includes(url),
      result: { stdout },
    })),
  ];
}

function precheckOf(scenario: Scenario) {
  const runner = new FakeRunner(responses(scenario));
  const context: CommandContext = {
    json: false,
    options: {},
    deps: { ...harness().deps, runner },
  };
  return precheck(context, "/repo", REPO, 42, ["reviewer-bot"]);
}

const diskLayerAdded = overlay(OFF, { prometheus: [PROM, DISK_LAYER] });

describe("judge precheck matches an overlay edit that adds a layer an off flag gates", () => {
  it("matches a feature-flagged diff whose overlay adds a Prometheus disk-rules layer, when the code reads the flag", async () => {
    const report = await precheckOf({
      diff: `${addsDiskLayer}\n${readsDisk}`,
      judgeLayers: true,
      headVps: diskLayerAdded,
    });
    expect(report).toMatchObject({ patternMatches: true });
  });

  it("refuses the same overlay edit when no code reads the flag, and names the missing read", async () => {
    const report = await precheckOf({
      diff: addsDiskLayer,
      judgeLayers: true,
      headVps: diskLayerAdded,
    });
    expect(report).toMatchObject({ patternMatches: false });
    expect(report.hints).toMatchObject({
      overlayEditRefusal: expect.stringContaining(`does not read ${DISK_FLAG}`),
    });
  });

  it("refuses a layer whose component does not declare its layers filtered by valuesFlags, even when the code reads the flag", async () => {
    const report = await precheckOf({
      diff: `${addsOciLayer}\n${readsOci}`,
      judgeLayers: true,
      headVps: overlay(OFF, { prometheus: [PROM], "oci-registry": [OCI] }),
    });
    expect(report).toMatchObject({ patternMatches: false });
    expect(report.hints).toMatchObject({
      overlayEditRefusal: expect.stringContaining(
        "is not declared filtered: infra/catalog/components.yaml does not set layersFilteredByValuesFlags on oci-registry",
      ),
    });
  });

  it("reads no overlay edit when judge-overlay-layers is off in local, as main does", async () => {
    const report = await precheckOf({
      diff: `${addsDiskLayer}\n${readsDisk}`,
      judgeLayers: false,
      headVps: diskLayerAdded,
    });
    expect(report).toMatchObject({ patternMatches: false });
    expect(report.hints).not.toHaveProperty("overlayEditRefusal");
  });
});
