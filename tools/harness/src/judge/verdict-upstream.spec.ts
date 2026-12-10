import { describe, expect, it } from "vitest";
import { NONE_PROVEN } from "./identity.js";
import { assess } from "./verdict.js";

const PATH = "tools/kore/src/cli/commands-backup-data.ts";
const GATED = {
  flags: [],
  flagPresentAndOff: false,
  upstreamGates: [
    { name: "dataBackupCommand", path: PATH, flags: ["database-backups"] },
  ],
};
const MISMATCH =
  "feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay";

describe("assess feature-flagged passes an upstream gate only in enforce mode", () => {
  it("passes the pattern when the upstream rule is enforced", () => {
    expect(
      assess(
        "feature-flagged",
        { ...GATED, upstreamMode: "enforce" },
        [],
        false,
        NONE_PROVEN,
      ),
    ).toMatchObject({ patternMatches: true });
  });

  it("keeps gating not verified for the judge when the upstream rule passes", () => {
    expect(
      assess(
        "feature-flagged",
        { ...GATED, upstreamMode: "enforce" },
        [],
        false,
        NONE_PROVEN,
      ).unverified,
    ).toContain("gating not verified");
  });

  it("keeps the mismatch in audit mode, and reports what enforce would pass", () => {
    const found = assess(
      "feature-flagged",
      { ...GATED, upstreamMode: "audit" },
      [],
      false,
      NONE_PROVEN,
    );
    expect(found).toMatchObject({
      patternMatches: false,
      patternMismatch: MISMATCH,
    });
    expect(found.upstreamAudit?.file).toBe(PATH);
    expect(found.upstreamAudit?.detail).toContain("would pass");
    expect(found.upstreamAudit?.detail).toContain("dataBackupCommand");
    expect(found.upstreamAudit?.detail).toContain("database-backups");
  });

  it("is audit mode when the mode is not given, so an omitted mode blocks nothing new", () => {
    expect(assess("feature-flagged", GATED, [])).toMatchObject({
      patternMatches: false,
    });
  });

  it("reports no upstream audit when no gate was found", () => {
    expect(
      assess(
        "feature-flagged",
        { flags: [], flagPresentAndOff: false, upstreamMode: "audit" },
        [],
      ).upstreamAudit,
    ).toBeUndefined();
  });

  it("matches on the existing rule without an audit note when the flag is already off", () => {
    expect(
      assess(
        "feature-flagged",
        {
          flags: [],
          flagPresentAndOff: true,
          existingFlags: ["a"],
          upstreamMode: "audit",
        },
        [],
      ),
    ).toMatchObject({ patternMatches: true });
  });
});

describe("assess reports an upstream pass only when enforce lets the gate pass the pattern", () => {
  it("reports the gated file as an upstream pass when the upstream rule is enforced", () => {
    expect(
      assess(
        "feature-flagged",
        { ...GATED, upstreamMode: "enforce" },
        [],
        false,
        NONE_PROVEN,
      ).upstreamPass,
    ).toEqual({ file: PATH, rule: "judge-upstream-gate" });
  });

  it("reports no upstream pass in audit mode, where the gate is only a would-pass audit", () => {
    const found = assess(
      "feature-flagged",
      { ...GATED, upstreamMode: "audit" },
      [],
      false,
      NONE_PROVEN,
    );
    expect(found.upstreamPass).toBeUndefined();
    expect(found.upstreamAudit?.file).toBe(PATH);
  });

  it("reports no upstream pass when no gate was held", () => {
    expect(
      assess(
        "feature-flagged",
        {
          flags: [],
          flagPresentAndOff: true,
          existingFlags: ["a"],
          upstreamMode: "enforce",
        },
        [],
      ).upstreamPass,
    ).toBeUndefined();
  });
});

describe("assess reads an upstream gate hint only when it is a list of gates", () => {
  it("keeps the mismatch and reports no audit when the gate hint is not a list", () => {
    const found = assess(
      "feature-flagged",
      {
        flags: [],
        flagPresentAndOff: false,
        upstreamGates: "not-a-list",
        upstreamMode: "audit",
      },
      [],
    );
    expect(found).toMatchObject({
      patternMatches: false,
      patternMismatch: MISMATCH,
    });
    expect(found.upstreamAudit).toBeUndefined();
  });
});

describe("assess names the gate and its flags in the upstream audit", () => {
  it("names the gate and its flags in the upstream audit", () => {
    const found = assess(
      "feature-flagged",
      { ...GATED, upstreamMode: "audit" },
      [],
      false,
      NONE_PROVEN,
    );
    expect(found.upstreamAudit?.gate).toContain("dataBackupCommand");
    expect(found.upstreamAudit?.flags).toBe("database-backups");
  });

  it("keeps the gate and its flags within the ledger's 400 characters, saying how many gates it left out", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      name: `gateFunction${i}`,
      path: `tools/kore/src/cli/commands-backup-data-${i}.ts`,
      flags: [`database-backups-${i}`],
    }));
    const found = assess(
      "feature-flagged",
      {
        flags: [],
        flagPresentAndOff: false,
        upstreamMode: "audit",
        upstreamGates: many,
      },
      [],
      false,
      NONE_PROVEN,
    );
    expect(found.upstreamAudit?.gate.length).toBeLessThanOrEqual(400);
    expect(found.upstreamAudit?.gate).toMatch(/; and \d+ more$/);
    expect(found.upstreamAudit?.flags.length).toBeLessThanOrEqual(400);
  });
});
