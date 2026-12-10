import { describe, expect, it } from "vitest";
import type { ManifestEntry } from "./manifest.js";
import {
  retireRefusals,
  type RetireEnvironment,
  type RetireFacts,
} from "./retire-verdict.js";

const FLAG = "loop-owner-stop";
const ACTIVATED = "2026-11-01T00:00:00.000Z";
const ONE_DAY_LATER = new Date("2026-11-02T00:00:00.000Z");
const SOAK_DAYS = 14;

const HARNESS: ManifestEntry = {
  name: FLAG,
  kind: "harness",
  applies: ["local"],
  requires: [],
  pending: false,
  notApplicable: [],
};

const FEATURE_LOCAL_AND_VPS: ManifestEntry = {
  name: FLAG,
  kind: "feature",
  applies: ["local", "vps"],
  requires: [],
  pending: false,
  notApplicable: [],
};

const FEATURE_VPS_ONLY: ManifestEntry = {
  name: FLAG,
  kind: "feature",
  applies: ["vps"],
  requires: [],
  pending: false,
  notApplicable: [],
};

const provenIn = (name: string): RetireEnvironment => ({
  name,
  hasOverlay: true,
  on: true,
  proven: true,
  activated: ACTIVATED,
});

const unprovenOffIn = (name: string): RetireEnvironment => ({
  name,
  hasOverlay: true,
  on: false,
  proven: false,
  activated: undefined,
});

function facts(overrides: Partial<RetireFacts> = {}): RetireFacts {
  return {
    flag: FLAG,
    entry: HARNESS,
    environments: [provenIn("local")],
    reverts: [],
    soakDays: SOAK_DAYS,
    now: ONE_DAY_LATER,
    localRule: true,
    requiredBy: [],
    ...overrides,
  };
}

describe("retiring a flag that is already retired", () => {
  it("refuses it, and names the flag", () => {
    const reasons = retireRefusals(
      facts({ entry: { ...HARNESS, retired: true } }),
    );

    expect(reasons).toEqual([
      `${FLAG} is already retired; its entries stay until a later change can show that no older harness bundle reads them`,
    ]);
  });
});

describe("retiring a flag under the local rule", () => {
  it("retires a harness flag that is on, proven and activated in local, with no soak", () => {
    expect(retireRefusals(facts())).toEqual([]);
  });

  it("ignores vps, where a feature flag is off and unproven", () => {
    const reasons = retireRefusals(
      facts({
        entry: FEATURE_LOCAL_AND_VPS,
        environments: [provenIn("local"), unprovenOffIn("vps")],
      }),
    );

    expect(reasons).toEqual([]);
  });

  it("refuses a flag that is off in local, and names the flag and the environment", () => {
    const reasons = retireRefusals(
      facts({
        environments: [{ ...provenIn("local"), on: false }],
      }),
    );

    expect(reasons).toEqual([`${FLAG} is off in local`]);
  });

  it("refuses a flag with no recorded outcome in local, and names it", () => {
    const reasons = retireRefusals(
      facts({
        environments: [{ ...provenIn("local"), proven: false }],
      }),
    );

    expect(reasons).toEqual([`${FLAG} has no recorded outcome in local`]);
  });

  it("refuses a flag with no recorded activation in local, and names it", () => {
    const reasons = retireRefusals(
      facts({
        environments: [{ ...provenIn("local"), activated: undefined }],
      }),
    );

    expect(reasons).toEqual([`${FLAG} has no recorded activation in local`]);
  });

  it("refuses a flag that another flag requires, and names that other flag", () => {
    const reasons = retireRefusals(facts({ requiredBy: ["flag-waiting"] }));

    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toContain("flag-waiting");
    expect(reasons[0]).toContain(FLAG);
  });

  it("keeps the soak for a feature flag that does not apply to local", () => {
    const reasons = retireRefusals(
      facts({
        entry: FEATURE_VPS_ONLY,
        environments: [provenIn("vps")],
      }),
    );

    expect(reasons.join("; ")).toContain("has not elapsed");
  });

  it("refuses an environment flag under the local rule, as today", () => {
    const reasons = retireRefusals(
      facts({
        entry: { ...HARNESS, kind: "environment" },
      }),
    );

    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toContain("environment");
  });

  it("refuses a harness flag while the local rule is off, as on main", () => {
    const reasons = retireRefusals(facts({ localRule: false }));

    expect(reasons).toHaveLength(1);
    expect(reasons[0]).toContain("only a feature flag retires");
  });
});
