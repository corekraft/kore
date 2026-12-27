import { describe, expect, it } from "vitest";
import { entryRule, type EntryPair } from "./activation-entry.js";

type Obj = Record<string, unknown>;

const PATH = "infra/activations.yaml";
const ENTRY = {
  flag: "in-cluster-ca",
  environment: "vps",
  activatedAt: "2026-12-23T10:00:00.000Z",
  proof: "0100",
};
const OLD = {
  flag: "gateway-namespace-marks",
  environment: "vps",
  activatedAt: "2026-12-10T01:37:59.185Z",
  proof: "0191",
};
const ONE_FLIP = [
  { flag: "in-cluster-ca", environment: "vps", production: true },
];

const pair = (before: Obj | undefined, after: Obj | undefined): EntryPair => ({
  path: PATH,
  before,
  after,
});

const file = (activations: Obj[], extra: Obj = {}): Obj => ({
  activations,
  ...extra,
});

describe("entryRule accepts one added entry that matches the one turn-on", () => {
  it("returns the added entry with its proof, and no refusal", () => {
    const result = entryRule(pair(file([OLD]), file([OLD, ENTRY])), ONE_FLIP);
    expect(result).toEqual({ refusals: [], entries: [ENTRY] });
  });
});

describe("entryRule refuses any change of the file beside its one added entry", () => {
  it("refuses a change of a key other than the activations list", () => {
    const result = entryRule(
      pair(file([OLD], { note: "a" }), file([OLD, ENTRY], { note: "b" })),
      ONE_FLIP,
    );
    expect(result.entries).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      `${PATH} changes more than its activations list`,
    );
  });

  it("refuses a change of an entry that already existed", () => {
    const edited = { ...OLD, proof: "0999" };
    const result = entryRule(
      pair(file([OLD]), file([edited, ENTRY])),
      ONE_FLIP,
    );
    expect(result.entries).toEqual([]);
    expect(result.refusals.join(" ")).toContain("changes an existing entry");
  });

  it("refuses two entries for the same turn-on, since one turn-on records one entry", () => {
    const second = { ...ENTRY, proof: "0101" };
    const result = entryRule(
      pair(file([OLD]), file([OLD, ENTRY, second])),
      ONE_FLIP,
    );
    expect(result.entries).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "adds two entries for in-cluster-ca in vps",
    );
  });

  it("accepts one entry for each of two turn-ons in one PR", () => {
    const gateway = { ...ENTRY, flag: "gateway", proof: "0101" };
    const result = entryRule(pair(file([OLD]), file([OLD, ENTRY, gateway])), [
      ...ONE_FLIP,
      { flag: "gateway", environment: "vps", production: true },
    ]);
    expect(result).toEqual({ refusals: [], entries: [ENTRY, gateway] });
  });

  it("refuses a file with no activations list to compare", () => {
    const result = entryRule(pair({ other: 1 }, { other: 1 }), ONE_FLIP);
    expect(result.entries).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      `${PATH} has no activations list`,
    );
  });
});

describe("entryRule refuses an entry that does not match the turn-on", () => {
  it("refuses an entry for another flag than the turn-on", () => {
    const other = { ...ENTRY, flag: "gateway" };
    const result = entryRule(pair(file([OLD]), file([OLD, other])), ONE_FLIP);
    expect(result.entries).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "adds an entry for gateway in vps, but the turn-on is in-cluster-ca in vps",
    );
  });

  it("refuses an entry for another environment than the turn-on", () => {
    const other = { ...ENTRY, environment: "nonprod" };
    const result = entryRule(pair(file([OLD]), file([OLD, other])), ONE_FLIP);
    expect(result.refusals.join(" ")).toContain("in nonprod, but the turn-on");
  });

  it("refuses an added entry when the PR turns on no flag outside local", () => {
    const result = entryRule(pair(file([OLD]), file([OLD, ENTRY])), []);
    expect(result.entries).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "turns on no flag outside local",
    );
  });

  it("refuses an added entry that is missing one of its four fields, and names the field", () => {
    const partial = Object.fromEntries(
      Object.entries(ENTRY).filter(([key]) => key !== "proof"),
    );
    const result = entryRule(pair(file([OLD]), file([OLD, partial])), ONE_FLIP);
    expect(result.entries).toEqual([]);
    expect(result.refusals.join(" ")).toContain("adds an entry with no proof");
  });
});

describe("entryRule reports a file it cannot read, and no pair", () => {
  it("refuses a file that is unreadable at the base", () => {
    const result = entryRule(pair(undefined, file([ENTRY])), ONE_FLIP);
    expect(result.refusals.join(" ")).toContain(
      `${PATH} cannot be read at the base`,
    );
  });

  it("refuses a file that is unreadable at the head", () => {
    const result = entryRule(pair(file([OLD]), undefined), ONE_FLIP);
    expect(result.refusals.join(" ")).toContain(
      `${PATH} cannot be read at the head`,
    );
  });

  it("passes with no refusal when the file is not in the change", () => {
    expect(entryRule(undefined, ONE_FLIP)).toEqual({
      refusals: [],
      entries: [],
    });
  });
});
