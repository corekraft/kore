import { describe, expect, it } from "vitest";
import type { ManifestEntry } from "./manifest.js";
import { retireRefusals, type RetireFacts } from "./retire-verdict.js";

const FLAG = "loop-owner-stop";

const RETIRED_HARNESS: ManifestEntry = {
  name: FLAG,
  kind: "harness",
  applies: ["local"],
  requires: [],
  pending: false,
  notApplicable: [],
  retired: true,
};

const facts: RetireFacts = {
  flag: FLAG,
  entry: RETIRED_HARNESS,
  environments: [],
  reverts: [],
  soakDays: 14,
  now: new Date("2026-12-10T00:00:00.000Z"),
  localRule: false,
  requiredBy: [],
};

describe("retiring a flag that is already retired", () => {
  it("refuses it, and names the flag", () => {
    expect(retireRefusals(facts)).toEqual([
      `${FLAG} is already retired; its entries stay until a later change can show that no older harness bundle reads them`,
    ]);
  });
});
