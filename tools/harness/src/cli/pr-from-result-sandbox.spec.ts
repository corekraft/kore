import { describe, expect, it } from "vitest";
import { sandboxRunOf } from "./pr-from-result-result.js";

describe("the sandbox run name that the lead gives with --sandbox-run", () => {
  it("returns a name of lower-case letters, digits and hyphens", () => {
    expect(sandboxRunOf({ "sandbox-run": "run-7261-a" })).toBe("run-7261-a");
  });

  it("accepts a name of exactly 63 characters", () => {
    const name = "a".repeat(63);
    expect(sandboxRunOf({ "sandbox-run": name })).toBe(name);
  });

  it("refuses a missing name, in one sentence that says what to pass", () => {
    expect(() => sandboxRunOf({})).toThrow(
      "The option --sandbox-run is missing, so nothing was read or changed; pass the sandbox run name that the lead gives, with lower-case letters, digits and hyphens, at most 63 characters.",
    );
  });

  it("refuses the flag given with no name after it, in one sentence that says what to pass", () => {
    expect(() => sandboxRunOf({ "sandbox-run": true })).toThrow(
      "The option --sandbox-run has no name after it, so nothing was read or changed; pass the sandbox run name that the lead gives, with lower-case letters, digits and hyphens, at most 63 characters.",
    );
  });

  it.each([
    ["an upper-case letter", "Run-7261"],
    ["an underscore", "run_7261"],
    ["a space", "run 7261"],
    ["a dot", "run.7261"],
    ["an empty name", ""],
    ["a name of 64 characters", "a".repeat(64)],
  ])(
    "refuses a name with %s, in one sentence that says what to use",
    (_label, value) => {
      expect(() => sandboxRunOf({ "sandbox-run": value })).toThrow(
        /^The --sandbox-run value .* is not a sandbox run name, so nothing was read or changed; use up to 63 lower-case letters, digits and hyphens, such as run-7261-a\.$/u,
      );
    },
  );
});
