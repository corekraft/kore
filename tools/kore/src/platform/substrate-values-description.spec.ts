import { describe, expect, test } from "vitest";
import {
  isValuesDescription,
  substrateReleaseNames,
  valuesDescription,
} from "./substrate-values-description.js";

describe("valuesDescription", () => {
  test("names values that read x by the sha256 of x, after the values prefix", () => {
    expect(valuesDescription("x")).toBe(
      "kore substrate values sha256:2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881",
    );
  });

  test("names other values by their own sha256", () => {
    expect(valuesDescription("a")).toBe(
      "kore substrate values sha256:ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb",
    );
  });
});

describe("isValuesDescription", () => {
  test("recognises a description that valuesDescription wrote", () => {
    expect(isValuesDescription(valuesDescription("x"))).toBe(true);
  });

  test("does not recognise a description that a person or another release wrote", () => {
    expect(isValuesDescription("kore platform up")).toBe(false);
    expect(isValuesDescription("")).toBe(false);
  });
});

describe("substrateReleaseNames", () => {
  test("holds the substrate release and the service release, and no other", () => {
    expect([...substrateReleaseNames]).toEqual([
      "kore-agent-substrate",
      "kore-agent-runtime",
    ]);
  });
});
