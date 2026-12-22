import { describe, expect, it } from "vitest";
import { modelFamilyOf } from "./model-family.js";

describe("modelFamilyOf: versions of one model share a family", () => {
  it("reads Sonnet 5.5 and Sonnet 5.6 as one family", () => {
    expect(modelFamilyOf("claude-sonnet-5-5")).toBe(
      modelFamilyOf("claude-sonnet-5-6"),
    );
  });

  it("keeps Haiku, Opus and Fable in families of their own", () => {
    const families = [
      "claude-haiku-5-5",
      "claude-opus-5-5",
      "claude-opus-5-6",
      "claude-fable-5-2",
      "claude-sonnet-5-6",
    ].map(modelFamilyOf);
    expect(new Set(families).size).toBe(4);
  });

  it("reads an ID with no version suffix as its own family", () => {
    expect(modelFamilyOf("claude-future")).toBe("claude-future");
  });
});
