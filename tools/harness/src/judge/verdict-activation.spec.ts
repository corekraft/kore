import { describe, expect, it } from "vitest";
import { assess } from "./verdict.js";

const proven = {
  flips: [{ flag: "in-cluster-ca", environment: "vps", production: true }],
  refusals: [],
};

describe("assess activation passes only a flip with its proof and decision", () => {
  it("matches an activation whose flips are proven and whose refusals are empty", () => {
    expect(assess("activation", { activation: proven }, [])).toMatchObject({
      patternMatches: true,
    });
  });

  it("names the refusals when the activation carries any", () => {
    const refused = {
      flips: [],
      refusals: [
        "vps: no confirmed verification outcome of in-cluster-ca is recorded",
      ],
    };
    expect(assess("activation", { activation: refused }, [])).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "activation, but vps: no confirmed verification outcome of in-cluster-ca is recorded",
    });
  });

  it("refuses an activation that turns no flag on, even with no refusal", () => {
    expect(
      assess("activation", { activation: { flips: [], refusals: [] } }, []),
    ).toMatchObject({ patternMatches: false });
  });

  it("refuses an activation whose checks were never read", () => {
    expect(assess("activation", {}, [])).toMatchObject({
      patternMatches: false,
    });
  });

  it("leaves the outcome and its linked run record for the judge to read", () => {
    expect(assess("activation", { activation: proven }, []).unverified).toEqual(
      ["the linked run record shows the idea's expected result"],
    );
  });
});
