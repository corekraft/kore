import { afterEach, describe, expect, it, vi } from "vitest";
import { bundleCommit } from "./bundle-commit.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("bundleCommit", () => {
  it("returns the commit the bundle was built from", () => {
    vi.stubGlobal("__HARNESS_COMMIT__", "abc1234");

    expect(bundleCommit()).toBe("abc1234");
  });

  it("returns undefined when the bundle was built with an empty commit", () => {
    vi.stubGlobal("__HARNESS_COMMIT__", "");

    expect(bundleCommit()).toBeUndefined();
  });

  it("returns undefined when the bundle carries no commit stamp at all", () => {
    expect(bundleCommit()).toBeUndefined();
  });
});
