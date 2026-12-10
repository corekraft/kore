import { describe, expect, it } from "vitest";
import { precheck } from "../../../src/judge/index.js";
import type { CommandContext } from "../../../src/runtime/index.js";
import { FakeRunner, harness, provenIdea } from "../../../src/testing/index.js";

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
const RETIRED_CODE = "tools/kore/src/gateway.ts";

const retiredOverlay = [
  `diff --git a/${OVERLAY} b/${OVERLAY}`,
  `--- a/${OVERLAY}`,
  `+++ b/${OVERLAY}`,
  "@@ -1,3 +1,2 @@",
  '   "features": {',
  `-    "${FLAG}": true,`,
  "   }",
].join("\n");

const retiredCode = [
  `diff --git a/${RETIRED_CODE} b/${RETIRED_CODE}`,
  "deleted file mode 100644",
  `--- a/${RETIRED_CODE}`,
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-export const gateway = true;",
].join("\n");

const DIFF = [retiredOverlay, retiredCode].join("\n");

interface BaseState {
  rule?: boolean;
  retiring?: boolean;
}

function retirement(record: string | undefined, base: BaseState = {}) {
  const { rule = true, retiring = true } = base;
  const listing = record === undefined ? "" : `${RECORD}\n`;
  const baseOverlay = `{"features": {"${RULE_FLAG}": ${rule}, "${FLAG}": ${retiring}}}\n`;
  const runner = new FakeRunner([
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
      result: { stdout: DIFF },
    },
    {
      match: (_command, args) =>
        args.some((a) => a.includes(`/contents/${OVERLAY}?ref=${BASE}`)),
      result: { stdout: baseOverlay },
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
    {
      match: (_command, args) => args[0] === "issue" && args[1] === "view",
      result: { stdout: JSON.stringify({ comments: [] }) },
    },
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
  ]);
  const context: CommandContext = {
    json: false,
    options: {},
    deps: { ...harness().deps, runner },
  };
  return precheck(context, "/repo", REPO, PR, ["reviewer-bot"]);
}

describe("the judge precheck contract: a retirement pull request is a contract step when its flag has a recorded local outcome", () => {
  it.fails(
    "accepts the retirement while flag-retire-local is on at the base, with no Expand proof comment once the flag's local outcome is recorded at the head",
    async () => {
      expect(await retirement(provenIdea())).toMatchObject({
        patternMatches: true,
      });
    },
  );

  it("refuses the retirement while the flag-retire-local flag is off in the local overlay at the base", async () => {
    expect(await retirement(provenIdea(), { rule: false })).toMatchObject({
      patternMatches: false,
    });
  });

  it("refuses the retirement when the retiring flag is off in the local overlay at the base", async () => {
    expect(await retirement(provenIdea(), { retiring: false })).toMatchObject({
      patternMatches: false,
    });
  });

  it("refuses the retirement when no idea record at the head records an outcome for the flag", async () => {
    expect(await retirement(undefined)).toMatchObject({
      patternMatches: false,
    });
  });

  it("refuses the retirement when the only recorded outcome for the flag is in vps", async () => {
    expect(await retirement(provenIdea({ Environment: "vps" }))).toMatchObject({
      patternMatches: false,
    });
  });
});
