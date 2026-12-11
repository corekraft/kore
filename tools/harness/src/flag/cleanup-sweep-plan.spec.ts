import { describe, expect, it } from "vitest";
import type { ManifestEntry } from "./manifest.js";
import type { Proof } from "./proof.js";
import { planCleanupSweep } from "./cleanup-sweep-plan.js";

const PROOF: Proof = {
  idea: "0001",
  path: "docs/ideas/0001-proof.md",
  source: "live-run",
};

function entry(
  name: string,
  kind: ManifestEntry["kind"] = "feature",
  overrides: Partial<ManifestEntry> = {},
): ManifestEntry {
  return {
    name,
    kind,
    applies: ["local"],
    requires: [],
    pending: false,
    notApplicable: [],
    ...overrides,
  };
}

function plan(
  manifest: ManifestEntry[],
  features: Record<string, boolean>,
  proofed: string[],
  exclusions?: Parameters<typeof planCleanupSweep>[0]["exclusions"],
) {
  return planCleanupSweep({
    environment: "local",
    manifest,
    features,
    proofs: new Map(proofed.map((name) => [name, PROOF])),
    ...(exclusions === undefined ? {} : { exclusions }),
  });
}

describe("cleanup sweep candidates", () => {
  it("sorts the skipped flags by name too", () => {
    const result = plan(
      [entry("b-unproven"), entry("a-unproven")],
      { "a-unproven": true, "b-unproven": true },
      [],
    );
    expect(result.skipped.map((skip) => skip.flag)).toEqual([
      "a-unproven",
      "b-unproven",
    ]);
  });

  it("picks each feature and harness flag that is on in local with a recorded outcome, sorted by name", () => {
    const result = plan(
      [
        entry("zeta-feature"),
        entry("alpha-harness", "harness"),
        entry("mid-feature"),
      ],
      { "zeta-feature": true, "alpha-harness": true, "mid-feature": true },
      ["zeta-feature", "alpha-harness", "mid-feature"],
    );
    expect(result.candidates).toEqual([
      "alpha-harness",
      "mid-feature",
      "zeta-feature",
    ]);
    expect(result.skipped).toEqual([]);
  });

  it("leaves out a flag that is off in local without naming it as skipped", () => {
    const result = plan([entry("off-feature")], { "off-feature": false }, [
      "off-feature",
    ]);
    expect(result).toEqual({ candidates: [], skipped: [] });
  });

  it("leaves out a retired flag without naming it as skipped", () => {
    const result = plan(
      [entry("gone-feature", "feature", { retired: true })],
      { "gone-feature": true },
      ["gone-feature"],
    );
    expect(result).toEqual({ candidates: [], skipped: [] });
  });
});

describe("cleanup sweep skips", () => {
  it("skips an environment flag on in local and names the reason", () => {
    const result = plan(
      [entry("env-flag", "environment")],
      { "env-flag": true },
      ["env-flag"],
    );
    expect(result.candidates).toEqual([]);
    expect(result.skipped).toEqual([
      {
        flag: "env-flag",
        reason: "an environment flag gets no cleanup ticket",
      },
    ]);
  });

  it("skips a flag on in local with no recorded outcome and names the reason", () => {
    const result = plan([entry("unproven")], { unproven: true }, []);
    expect(result.candidates).toEqual([]);
    expect(result.skipped).toEqual([
      {
        flag: "unproven",
        reason:
          "it has no recorded verification outcome, so it gets no cleanup ticket yet",
      },
    ]);
  });

  it("skips a flag that an open ticket already deletes, and names that ticket", () => {
    const result = plan(
      [entry("orchestrator-tick", "harness")],
      { "orchestrator-tick": true },
      ["orchestrator-tick"],
    );
    expect(result.candidates).toEqual([]);
    expect(result.skipped).toEqual([
      {
        flag: "orchestrator-tick",
        reason:
          "an open ticket deletes its feature: [Remove orchestrate tick and the orchestrator domain](https://github.com/corekraft/kore/issues/2668)",
      },
    ]);
  });

  it("reads the exclusion list it is given, not a flag name it knows", () => {
    const result = plan(
      [entry("named-elsewhere", "harness")],
      { "named-elsewhere": true },
      ["named-elsewhere"],
      [
        {
          flag: "named-elsewhere",
          title: "Remove the elsewhere feature",
          url: "https://github.com/corekraft/kore/issues/1",
        },
      ],
    );
    expect(result.candidates).toEqual([]);
    expect(result.skipped[0]?.reason).toBe(
      "an open ticket deletes its feature: [Remove the elsewhere feature](https://github.com/corekraft/kore/issues/1)",
    );
  });
});
