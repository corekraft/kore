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
const FLAG = "prometheus-disk-alerts";
const GATED = "infra/environments/common/values/prometheus-disk.yaml";
const ADDED = "infra/environments/common/values/prometheus-reload.yaml";
const LOCAL = "infra/environments/local/environment.yaml";
const VPS = "infra/environments/vps/environment.yaml";
const CATALOG = "infra/catalog/components.yaml";

const at = (ref: string, path: string): string =>
  `repos/${REPO}/contents/${path}?ref=${ref}`;

const overlay = (flag: boolean, layers: string[]): string =>
  JSON.stringify({
    features: { [FLAG]: flag },
    componentValues: { prometheus: layers },
  });

const SOURCE_DIFF = [
  "diff --git a/tools/kore/src/observability/disk-rules.ts b/tools/kore/src/observability/disk-rules.ts",
  "--- a/tools/kore/src/observability/disk-rules.ts",
  "+++ b/tools/kore/src/observability/disk-rules.ts",
  "@@ -1 +1,2 @@",
  " export {};",
  `+if (features.isEnabled("${FLAG}")) {`,
].join("\n");

const LAYER_DIFF = [
  `diff --git a/${VPS} b/${VPS}`,
  `--- a/${VPS}`,
  `+++ b/${VPS}`,
  "@@ -1 +1 @@",
  `-  "componentValues": { "prometheus": ["${GATED}"] }`,
  `+  "componentValues": { "prometheus": ["${GATED}", "${ADDED}"] }`,
].join("\n");

interface Fixture {
  diff: string;
  catalog: string;
  vpsFlag?: boolean;
  headFeatures?: boolean;
}

function precheckOf({
  diff,
  catalog,
  vpsFlag = false,
  headFeatures = vpsFlag,
}: Fixture) {
  const texts: Record<string, string> = {
    [at(BASE, "infra/environments")]: "local\nvps\n",
    [at(BASE, "infra/environments/local")]: `${LOCAL}\n`,
    [at(BASE, "infra/environments/vps")]: `${VPS}\n`,
    [at(BASE, LOCAL)]: overlay(false, []),
    [at(BASE, VPS)]: overlay(vpsFlag, [GATED]),
    [at(HEAD, VPS)]: overlay(headFeatures, [GATED, ADDED]),
    [at(BASE, CATALOG)]: catalog,
  };
  const runner = new FakeRunner([
    {
      match: (_command, args) =>
        args.includes("--jq") && args.some((a) => a.includes("/compare/")),
      result: { stdout: `${BASE}\n` },
    },
    ...Object.entries(texts).map(([key, stdout]): FakeResponse => ({
      match: (_command, args) => args.includes(key),
      result: { stdout },
    })),
    {
      match: (_command, args) => args[1] === "view" && args[2] === "42",
      result: {
        stdout: JSON.stringify({
          body: "Safety pattern: feature-flagged",
          baseRefOid: BASE,
          headRefOid: HEAD,
          commits: [{ committedDate: "2026-11-14T10:00:00Z" }],
        }),
      },
    },
    { match: (_command, args) => args[1] === "diff", result: { stdout: diff } },
    {
      match: (_command, args) => args.some((a) => a.includes("/compare/")),
      result: {
        stdout: JSON.stringify({
          behind_by: 0,
          merge_base_commit: { sha: BASE },
        }),
      },
    },
  ]);
  const context: CommandContext = {
    json: false,
    options: {},
    deps: { ...harness().deps, runner },
  };
  return precheck(context, "/repo", REPO, 42, ["reviewer-bot"]);
}

const GATING = JSON.stringify({
  components: [{ name: "prometheus", valuesFlags: { [ADDED]: FLAG } }],
});
const UNGATED = JSON.stringify({ components: [{ name: "prometheus" }] });
const diff = `${SOURCE_DIFF}\n${LAYER_DIFF}`;
const CATALOG_DIFF = [
  `diff --git a/${CATALOG} b/${CATALOG}`,
  `--- a/${CATALOG}`,
  `+++ b/${CATALOG}`,
  "@@ -1 +1 @@",
  '-  "components": []',
  `+  "components": [{ "name": "prometheus" }]`,
].join("\n");

describe("judge precheck passes a feature-flagged diff whose overlay edit adds a layer an off flag gates", () => {
  it("matches when the flag is off in every overlay and the catalog gates the added layer", async () => {
    const report = await precheckOf({ diff, catalog: GATING });
    expect(report).toMatchObject({ patternMatches: true });
    expect(report).not.toHaveProperty("patternMismatch");
  });
});

const MAIN_MISMATCH =
  "feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay";

describe("judge precheck refuses a feature-flagged diff whose overlay edit adds a layer no off flag gates", () => {
  it("refuses a layer the catalog gates with no flag, with the mismatch main gives", async () => {
    const report = await precheckOf({ diff, catalog: UNGATED });
    expect(report).toMatchObject({ patternMismatch: MAIN_MISMATCH });
  });

  it("refuses a layer whose flag is on in an overlay, with the mismatch main gives", async () => {
    const report = await precheckOf({ diff, catalog: GATING, vpsFlag: true });
    expect(report).toMatchObject({ patternMismatch: MAIN_MISMATCH });
  });

  it("refuses a layer added beside an edit to the component catalog, with the mismatch main gives", async () => {
    const report = await precheckOf({
      diff: `${diff}\n${CATALOG_DIFF}`,
      catalog: GATING,
    });
    expect(report).toMatchObject({ patternMismatch: MAIN_MISMATCH });
  });

  it("refuses a layer added beside a change to a feature value, with the mismatch main gives", async () => {
    const report = await precheckOf({
      diff,
      catalog: GATING,
      headFeatures: true,
    });
    expect(report).toMatchObject({ patternMismatch: MAIN_MISMATCH });
  });
});
