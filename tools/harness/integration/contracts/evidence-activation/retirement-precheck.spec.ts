import { describe, expect, it } from "vitest";
import { precheck } from "../../../src/judge/index.js";
import type { CommandContext } from "../../../src/runtime/index.js";
import {
  FakeRunner,
  type FakeResponse,
  harness,
  provenIdea,
} from "../../../src/testing/index.js";

const REPO = "corekraft/kore";
const PR = 42;
const BASE = "base0000";
const HEAD = "abc1234def5678abc1234def5678abc1234def56";
const COMMITTED = "2026-11-14T10:00:00Z";
const EXPAND_PR = 547;
const EXPAND_MERGED = "2026-11-10T00:00:00Z";
const IDEA = 1;
const RECORD = "0001-proof.md";
const FLAG = "ingress-agentgateway";
const RULE_FLAG = "flag-retire-local";
const OVERLAY = "infra/environments/local/environment.yaml";
const CATALOG = "infra/catalog/flags.yaml";
const LEDGER = ".kore/state/ledger.jsonl";
const RETIRED_CODE = "tools/kore/src/gateway.ts";

const activationLine = `{"schema":1,"id":"activation-1","source":"claude","kind":"flag.activated","occurredAt":"2026-11-20T00:00:00.000Z","recordedAt":"2026-11-20T00:00:00.000Z","idea":"${IDEA}","label":"${FLAG}@local"}\n`;

const retiredOverlay = [
  `diff --git a/${OVERLAY} b/${OVERLAY}`,
  `--- a/${OVERLAY}`,
  `+++ b/${OVERLAY}`,
  "@@ -1,3 +1,2 @@",
  '   "features": {',
  `-    "${FLAG}": true,`,
  "   }",
].join("\n");

const retiredCatalog = [
  `diff --git a/${CATALOG} b/${CATALOG}`,
  `--- a/${CATALOG}`,
  `+++ b/${CATALOG}`,
  "@@ -1,3 +1,2 @@",
  '   "flags": [',
  `-    { "name": "${FLAG}", "kind": "feature", "applies": ["local"] },`,
  "   ]",
].join("\n");

const retiredCode = [
  `diff --git a/${RETIRED_CODE} b/${RETIRED_CODE}`,
  "deleted file mode 100644",
  `--- a/${RETIRED_CODE}`,
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-export const gateway = true;",
].join("\n");

const DIFF = [retiredOverlay, retiredCatalog, retiredCode].join("\n");

const HARNESS_ENTRY = `"name": "${FLAG}", "kind": "harness", "applies": ["local"]`;

function harnessDiff(retiredMark: boolean, deletesCode = true): string {
  const mark = retiredMark ? ', "retired": true' : "";
  return [
    `diff --git a/${CATALOG} b/${CATALOG}`,
    `--- a/${CATALOG}`,
    `+++ b/${CATALOG}`,
    "@@ -1,3 +1,3 @@",
    '   "flags": [',
    `-    { ${HARNESS_ENTRY}, "requires": ["${RULE_FLAG}"] },`,
    `+    { ${HARNESS_ENTRY}${mark} },`,
    "   ]",
    ...(deletesCode ? [retiredCode] : []),
  ].join("\n");
}

interface BaseState {
  rule?: boolean;
  retiring?: boolean;
  kind?: "feature" | "environment";
  applies?: string[];
  activated?: boolean;
}

const NO_COMMENTS: FakeResponse[] = [
  {
    match: (_command, args) =>
      args[0] === "api" && args.includes(`repos/${REPO}/issues/${PR}/comments`),
    result: { stdout: "[[]]" },
  },
  {
    match: (_command, args) => args[0] === "issue" && args[1] === "view",
    result: { stdout: JSON.stringify({ comments: [] }) },
  },
];

function answers(
  record: string | undefined,
  baseOverlay: string,
  baseCatalog: string,
  diff: string,
): FakeResponse[] {
  const listing = record === undefined ? "" : `${RECORD}\n`;
  return [
    {
      match: (_command, args) =>
        args[0] === "pr" && args[1] === "view" && args[2] === String(PR),
      result: {
        stdout: JSON.stringify({
          body: [
            "Safety pattern: expand-contract",
            `Expand step: #${EXPAND_PR}`,
            `Idea: ${IDEA}`,
          ].join("\n"),
          baseRefOid: BASE,
          headRefOid: HEAD,
          commits: [{ committedDate: COMMITTED }],
        }),
      },
    },
    {
      match: (_command, args) =>
        args[0] === "pr" && args[1] === "view" && args[2] === String(EXPAND_PR),
      result: { stdout: JSON.stringify({ mergedAt: EXPAND_MERGED }) },
    },
    {
      match: (_command, args) => args[0] === "pr" && args[1] === "diff",
      result: { stdout: diff },
    },
    {
      match: (_command, args) =>
        args.some((a) => a.includes(`/contents/${OVERLAY}?ref=${BASE}`)),
      result: { stdout: baseOverlay },
    },
    {
      match: (_command, args) =>
        args.some((a) => a.includes(`/contents/${CATALOG}?ref=${BASE}`)),
      result: { stdout: baseCatalog },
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
    ...NO_COMMENTS,
    {
      match: (_command, args) =>
        args.some((a) => a.includes(`/contents/docs/ideas?ref=${HEAD}`)),
      result: { stdout: listing },
    },
    {
      match: (_command, args) =>
        args.some((a) =>
          a.includes(`/contents/docs/ideas/${RECORD}?ref=${HEAD}`),
        ),
      result: { stdout: record ?? "" },
    },
  ];
}

function precheckWith(
  record: string | undefined,
  baseOverlay: string,
  baseCatalog: string,
  diff: string,
  activated: boolean,
) {
  const fixture = harness(activated ? { [LEDGER]: activationLine } : {});
  const runner = new FakeRunner(
    answers(record, baseOverlay, baseCatalog, diff),
  );
  const context: CommandContext = {
    json: false,
    options: {},
    deps: { ...fixture.deps, runner },
  };
  return precheck(context, "/repo", REPO, PR, ["reviewer-bot"]);
}

function retirement(record: string | undefined, base: BaseState = {}) {
  const {
    rule = true,
    retiring = true,
    kind = "feature",
    applies = ["local"],
    activated = true,
  } = base;
  const baseOverlay = `{"features": {"${RULE_FLAG}": ${rule}, "${FLAG}": ${retiring}}}\n`;
  const baseCatalog = `${JSON.stringify({ flags: [{ name: FLAG, kind, applies }] })}\n`;
  return precheckWith(record, baseOverlay, baseCatalog, DIFF, activated);
}

function harnessRetirement(
  record: string | undefined,
  retiredMark: boolean,
  options: { deletesCode?: boolean; activated?: boolean } = {},
) {
  const baseOverlay = `{"features": {"${RULE_FLAG}": true, "${FLAG}": true}}\n`;
  const baseCatalog = `{"flags":[{"name":"${FLAG}","kind":"harness","applies":["local"],"requires":["${RULE_FLAG}"]}]}\n`;
  return precheckWith(
    record,
    baseOverlay,
    baseCatalog,
    harnessDiff(retiredMark, options.deletesCode ?? true),
    options.activated ?? true,
  );
}

describe("the judge precheck contract: a feature flag retirement is a contract step when its flag has a recorded local outcome", () => {
  it("accepts the retirement while flag-retire-local is on at the base, with the flag activated in local and no Expand proof comment, once the flag's local outcome is recorded at the head", async () => {
    expect(await retirement(provenIdea())).toMatchObject({
      patternMatches: true,
    });
  });

  it("refuses the retirement while the flag-retire-local flag is off in the local overlay at the base", async () => {
    expect(await retirement(provenIdea(), { rule: false })).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        `${RULE_FLAG} is off in the local overlay at the base`,
      ),
    });
  });

  it("refuses the retirement when the retiring flag is off in the local overlay at the base", async () => {
    expect(await retirement(provenIdea(), { retiring: false })).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        `${FLAG} is off in the local overlay at the base`,
      ),
    });
  });

  it("refuses the retirement when the ledger holds no activation of the flag in local", async () => {
    expect(await retirement(provenIdea(), { activated: false })).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        `${FLAG} has no recorded activation in local`,
      ),
    });
  });

  it("refuses the retirement of an environment flag", async () => {
    expect(
      await retirement(provenIdea(), { kind: "environment" }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        `${FLAG} is an environment flag`,
      ),
    });
  });

  it("refuses the retirement of a feature flag that does not apply to local", async () => {
    expect(await retirement(provenIdea(), { applies: ["vps"] })).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        `${FLAG} does not apply to local`,
      ),
    });
  });
});

describe("the judge precheck contract: a retirement is refused for each outcome that does not prove the flag", () => {
  it("refuses the retirement when the local outcome is recorded but refuted", async () => {
    expect(await retirement(provenIdea({ Result: "refuted" }))).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        `the local outcome for ${FLAG} at the head does not confirm it`,
      ),
    });
  });

  it("refuses the retirement when no idea record at the head records an outcome for the flag", async () => {
    expect(await retirement(undefined)).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        `no idea record at the head records an outcome for ${FLAG}`,
      ),
    });
  });

  it("refuses the retirement when the only recorded outcome for the flag is in vps", async () => {
    expect(await retirement(provenIdea({ Environment: "vps" }))).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        `record an outcome for ${FLAG} only outside local`,
      ),
    });
  });
});

describe("the judge precheck contract: a harness flag retirement is a contract step when its catalog entry is marked retired", () => {
  it("accepts the retirement of a harness flag whose catalog entry is marked retired, with its local overlay entry left true and no Expand proof comment", async () => {
    expect(await harnessRetirement(provenIdea(), true)).toMatchObject({
      patternMatches: true,
    });
  });

  it("refuses the same retirement of a harness flag when its catalog entry lacks the retired mark", async () => {
    expect(await harnessRetirement(provenIdea(), false)).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        "deletes 1 file(s); that is a contract step",
      ),
    });
  });

  it("refuses a mark-only retirement of a harness flag with no recorded activation in local, even though the diff alone matches the pattern", async () => {
    expect(
      await harnessRetirement(provenIdea(), true, {
        deletesCode: false,
        activated: false,
      }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        "has no recorded activation in local",
      ),
    });
  });
});
