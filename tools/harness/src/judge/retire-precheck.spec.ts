import { describe, expect, it } from "vitest";
import type { ManifestEntry } from "../flag/index.js";
import { parseDiff } from "./diff.js";
import {
  outcomeOf,
  retiredFlagsOf,
  retirementRefusals,
  type RetirementFacts,
} from "./retire-precheck.js";

const FLAG = "ingress-agentgateway";
const OVERLAY = "infra/environments/local/environment.yaml";
const CATALOG = "infra/catalog/flags.yaml";

const hunk = (path: string, lines: string[]) =>
  [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    "@@ -1,3 +1,2 @@",
    ...lines,
  ].join("\n");

const entry = (overrides: Partial<ManifestEntry> = {}): ManifestEntry => ({
  name: FLAG,
  kind: "feature",
  applies: ["local"],
  requires: [],
  pending: false,
  notApplicable: [],
  ...overrides,
});

const ready: RetirementFacts = {
  flag: FLAG,
  ruleOn: true,
  onAtBase: true,
  entry: entry(),
  activated: true,
  outcome: "proven",
  expandStep: 547,
  expandMerged: true,
};

describe("retiredFlagsOf", () => {
  it("names a flag that the diff removes from both the local overlay and the catalog", () => {
    const diff = [
      hunk(OVERLAY, [`-    "${FLAG}": true,`]),
      hunk(CATALOG, [
        `-    { "name": "${FLAG}", "kind": "feature", "applies": ["local"] },`,
      ]),
    ].join("\n");
    expect(retiredFlagsOf(parseDiff(diff))).toEqual([FLAG]);
  });

  it("ignores a flag the diff removes from the overlay but keeps in the catalog", () => {
    const diff = hunk(OVERLAY, [`-    "${FLAG}": true,`]);
    expect(retiredFlagsOf(parseDiff(diff))).toEqual([]);
  });
});

describe("retirementRefusals", () => {
  it("accepts a retirement whose every condition holds", () => {
    expect(retirementRefusals(ready)).toEqual([]);
  });

  it("accepts a harness flag that applies to local, as the rule covers feature and harness flags", () => {
    expect(
      retirementRefusals({
        ...ready,
        entry: entry({ kind: "harness" }),
      }),
    ).toEqual([]);
  });

  it("refuses a retirement while flag-retire-local is off at the base", () => {
    expect(retirementRefusals({ ...ready, ruleOn: false })).toEqual([
      expect.stringContaining("flag-retire-local is off in the local overlay"),
    ]);
  });

  it("refuses a flag that the catalog marks as not applying to local", () => {
    expect(
      retirementRefusals({
        ...ready,
        entry: entry({ notApplicable: ["local"] }),
      }),
    ).toEqual([expect.stringContaining("does not apply to local")]);
  });

  it("refuses a retirement that names no expand step", () => {
    expect(
      retirementRefusals({
        ...ready,
        expandStep: undefined,
        expandMerged: false,
      }),
    ).toEqual([expect.stringContaining("names no expand step")]);
  });

  it("refuses a retirement whose expand step has not merged", () => {
    expect(retirementRefusals({ ...ready, expandMerged: false })).toEqual([
      expect.stringContaining(
        "expand step on the Expand step line is not merged",
      ),
    ]);
  });
});

describe("outcomeOf", () => {
  const record = (fields: Record<string, string>) =>
    new Map(Object.entries({ Flag: FLAG, Environment: "local", ...fields }));

  it("reports a proven outcome when the flag's local proof is recorded", () => {
    expect(outcomeOf(FLAG, true, [record({})])).toBe("proven");
  });

  it("reports an unrecorded outcome when no record names the flag", () => {
    expect(outcomeOf(FLAG, false, [])).toBe("unrecorded");
  });

  it("reports an elsewhere outcome when only another environment names the flag", () => {
    expect(outcomeOf(FLAG, false, [record({ Environment: "vps" })])).toBe(
      "elsewhere",
    );
  });

  it("reports an unconfirmed outcome when the local record does not confirm the flag", () => {
    expect(outcomeOf(FLAG, false, [record({ Result: "refuted" })])).toBe(
      "unconfirmed",
    );
  });
});
