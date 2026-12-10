import { describe, expect, it } from "vitest";
import type { ManifestEntry } from "./manifest.js";
import {
  keepsLocalEntry,
  retireRefusals,
  type RetireEnvironment,
  type RetireFacts,
} from "./retire-verdict.js";

const FLAG = "loop-owner-stop";
const HARNESS: ManifestEntry = {
  name: FLAG,
  kind: "harness",
  applies: ["local"],
  requires: [],
  pending: false,
  notApplicable: [],
};
const local: RetireEnvironment = {
  name: "local",
  hasOverlay: true,
  on: true,
  proven: true,
  activated: "2026-11-01T00:00:00.000Z",
};

function facts(overrides: Partial<RetireFacts> = {}): RetireFacts {
  return {
    flag: FLAG,
    entry: HARNESS,
    environments: [local],
    reverts: [],
    soakDays: 14,
    now: new Date("2026-11-02T00:00:00.000Z"),
    localRule: true,
    requiredBy: [],
    ...overrides,
  };
}

describe("retiring a flag under the local rule", () => {
  it("retires a flag proven and activated in local, with no soak, whatever vps holds", () => {
    const vps: RetireEnvironment = {
      name: "vps",
      hasOverlay: true,
      on: false,
      proven: false,
      activated: undefined,
    };
    expect(retireRefusals(facts({ environments: [local, vps] }))).toEqual([]);
  });

  it("names each reason a flag is off, unproven or unactivated in local", () => {
    const off: RetireEnvironment = {
      ...local,
      on: false,
      proven: false,
      activated: undefined,
    };
    expect(retireRefusals(facts({ environments: [off] }))).toEqual([
      `${FLAG} is off in local`,
      `${FLAG} has no recorded outcome in local`,
      `${FLAG} has no recorded activation in local`,
    ]);
  });

  it("refuses a flag another flag requires, and names that flag", () => {
    expect(retireRefusals(facts({ requiredBy: ["flag-waiting"] }))).toEqual([
      `flag-waiting requires ${FLAG}, so ${FLAG} cannot retire until flag-waiting no longer names it in its requires`,
    ]);
  });

  it("refuses an environment flag as today", () => {
    const entry = { ...HARNESS, kind: "environment" as const };
    expect(retireRefusals(facts({ entry }))).toEqual([
      `${FLAG} is a environment flag; only a feature flag retires (ADR 0149)`,
    ]);
  });

  it("keeps the soak for a feature flag that does not apply to local", () => {
    const entry: ManifestEntry = {
      ...HARNESS,
      kind: "feature",
      applies: ["vps"],
    };
    const vps = { ...local, name: "vps" };
    expect(
      retireRefusals(facts({ entry, environments: [vps] })).join("; "),
    ).toContain("has not elapsed");
  });
});

describe("keeping the local entry of a retired flag", () => {
  it("keeps a harness flag's local entry only while the local rule is on", () => {
    expect(keepsLocalEntry(facts())).toBe(true);
    expect(keepsLocalEntry(facts({ localRule: false }))).toBe(false);
    expect(
      keepsLocalEntry(facts({ entry: { ...HARNESS, kind: "feature" } })),
    ).toBe(false);
  });
});
