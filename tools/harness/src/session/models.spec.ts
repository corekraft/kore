import { describe, expect, it } from "vitest";
import { displayName, modelOnScreen } from "./models.js";

describe("modelOnScreen", () => {
  it("verifies the requested model's display name", () => {
    expect(modelOnScreen("claude-opus-5-5", "x Opus 5.5 · Max")).toEqual({
      status: "verified",
    });
  });

  it("verifies an Opus 5.6 pane, and names an Opus 5.5 pane as a mismatch for it", () => {
    expect(displayName("claude-opus-5-6")).toBe("Opus 5.6");
    expect(modelOnScreen("claude-opus-5-6", "x Opus 5.6 · Max")).toEqual({
      status: "verified",
    });
    expect(modelOnScreen("claude-opus-5-6", "Opus 5.5")).toEqual({
      status: "mismatch",
      seen: "Opus 5.5",
    });
  });

  it("verifies a Sonnet 5.6 pane, and names a Sonnet 5.5 pane as a mismatch for it", () => {
    expect(displayName("claude-sonnet-5-6")).toBe("Sonnet 5.6");
    expect(modelOnScreen("claude-sonnet-5-6", "x Sonnet 5.6 · High")).toEqual({
      status: "verified",
    });
    expect(modelOnScreen("claude-sonnet-5-6", "Sonnet 5.5")).toEqual({
      status: "mismatch",
      seen: "Sonnet 5.5",
    });
  });

  it("reports another known model as a mismatch naming it", () => {
    expect(modelOnScreen("claude-opus-5-5", "Haiku 5.5")).toEqual({
      status: "mismatch",
      seen: "Haiku 5.5",
    });
  });

  it("does not match a longer version of the name", () => {
    expect(modelOnScreen("claude-sonnet-5-5", "Sonnet 5.55")).toEqual({
      status: "none",
    });
  });

  it("finds nothing for an unknown model ID or a blank screen", () => {
    expect(modelOnScreen("claude-future-9", "")).toEqual({ status: "none" });
    expect(displayName("claude-future-9")).toBeUndefined();
    expect(displayName("constructor")).toBeUndefined();
  });
});
