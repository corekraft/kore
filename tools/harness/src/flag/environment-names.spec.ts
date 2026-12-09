import { describe, expect, it } from "vitest";
import { namedBy, namesOf } from "./environment-names.js";

describe("namesOf gives a string environment as its only name", () => {
  it("returns the one name as a one-entry list", () => {
    expect(namesOf("kore-vps")).toEqual(["kore-vps"]);
  });
});

describe("namesOf gives a list environment as its names, in order", () => {
  it("returns every name of the list unchanged", () => {
    expect(namesOf(["vps", "kore-vps"])).toEqual(["vps", "kore-vps"]);
  });
});

describe("namedBy matches a value only to one of the names exactly", () => {
  it("accepts a value that equals one of the names", () => {
    expect(namedBy("kore-vps", ["vps", "kore-vps"])).toBe(true);
  });

  it("refuses a near miss of a name", () => {
    expect(namedBy("kore-vps-staging", ["vps", "kore-vps"])).toBe(false);
  });

  it("refuses an undefined value", () => {
    expect(namedBy(undefined, ["vps", "kore-vps"])).toBe(false);
  });
});
