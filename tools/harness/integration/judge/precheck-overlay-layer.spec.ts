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
const COMMITTED = "2026-11-14T10:00:00Z";
const FLAG = "prometheus-disk-alerts";
const VPS = "infra/environments/vps/environment.yaml";
const LOCAL = "infra/environments/local/environment.yaml";

const OFF_ONLY = `{"features": {"${FLAG}": false}}`;
const LISTS_ONE_LAYER = `{"features": {"${FLAG}": false}, "values": ["a.yaml"]}`;
const LISTS_TWO_LAYERS = `{"features": {"${FLAG}": false}, "values": ["a.yaml", "b.yaml"]}`;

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
  "@@ -1,3 +1,4 @@",
  '   "values": [',
  '+    "b.yaml",',
  '     "a.yaml"',
  "   ]",
].join("\n");

const resource = (path: string): string => `repos/${REPO}/contents/${path}`;

const contents = (ref: string, path: string, text: string): FakeResponse => ({
  match: (_command, args) => args.includes(`${resource(path)}?ref=${ref}`),
  result: { stdout: text },
});

const overlaysAt = (ref: string): FakeResponse[] => [
  {
    match: (_command, args) =>
      args.includes(`repos/${REPO}/contents/infra/environments?ref=${ref}`),
    result: { stdout: "local\nvps\n" },
  },
  ...["local", "vps"].map((environment): FakeResponse => ({
    match: (_command, args) =>
      args.includes(
        `repos/${REPO}/contents/infra/environments/${environment}?ref=${ref}`,
      ),
    result: {
      stdout: `infra/environments/${environment}/environment.yaml\n`,
    },
  })),
];

function precheckOf(diff: string) {
  const runner = new FakeRunner([
    {
      match: (_command, args) =>
        args.some((a) => a.includes("/compare/")) && args.includes("--jq"),
      result: { stdout: `${BASE}\n` },
    },
    ...overlaysAt(BASE),
    contents(BASE, LOCAL, OFF_ONLY),
    contents(BASE, VPS, LISTS_ONE_LAYER),
    contents(HEAD, VPS, LISTS_TWO_LAYERS),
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
      result: { stdout: diff },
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
  ]);
  const context: CommandContext = {
    json: false,
    options: {},
    deps: { ...harness().deps, runner },
  };
  return precheck(context, "/repo", REPO, 42, ["reviewer-bot"]);
}

describe("judge precheck passes a feature-flagged diff whose overlay edit lists a values layer", () => {
  it("matches code that reads a flag off in every overlay when the overlay only lists a values layer", async () => {
    const report = await precheckOf(`${SOURCE_DIFF}\n${LAYER_DIFF}`);
    expect(report).toMatchObject({ patternMatches: true });
    expect(report).not.toHaveProperty("patternMismatch");
  });
});
