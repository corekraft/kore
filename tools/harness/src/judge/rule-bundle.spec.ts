import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { ruleFilesOf, ruleHashOf } from "./none-rule.js";
import { bundledRuleSources, checkedRule, ruleDrift } from "./rule-bundle.js";

vi.mock("./none-rule.js", () => ({
  ruleFilesOf: vi.fn(),
  ruleHashOf: vi.fn(() => "hash-of-checkout"),
}));

const FS = {} as FileSystem;

describe("bundledRuleSources: a test run has no bundle record", () => {
  it("reads no source record outside a built bundle", () => {
    expect(bundledRuleSources()).toBeUndefined();
  });
});

describe("ruleDrift: the replay refuses sources that differ from the built bundle", () => {
  const checkout = { "charter-paths.ts": "a", "tooling.ts": "b" };

  it("names nothing when the checkout's sources equal the bundle's", () => {
    expect(
      ruleDrift(checkout, { "charter-paths.ts": "a", "tooling.ts": "b" }),
    ).toBeUndefined();
  });

  it("names a source whose content differs from the bundle's", () => {
    expect(
      ruleDrift(checkout, { "charter-paths.ts": "a", "tooling.ts": "old" }),
    ).toMatch(/tooling\.ts/);
  });

  it("names a source the bundle does not carry", () => {
    expect(ruleDrift(checkout, { "charter-paths.ts": "a" })).toMatch(
      /tooling\.ts/,
    );
  });

  it("names a source the checkout no longer has", () => {
    expect(
      ruleDrift(checkout, {
        "charter-paths.ts": "a",
        "tooling.ts": "b",
        "gone.ts": "c",
      }),
    ).toMatch(/gone\.ts/);
  });

  it("refuses when the bundle records no sources, and says to rebuild it", () => {
    expect(ruleDrift(checkout, undefined)).toMatch(/rebuild/);
  });
});

describe("checkedRule: the rule that runs is the checkout's only when the bundle has the same sources", () => {
  it("returns the rule hash when the checkout matches the bundle", async () => {
    vi.mocked(ruleFilesOf).mockResolvedValue({ "charter-paths.ts": "a" });
    expect(await checkedRule(FS, "/repo", { "charter-paths.ts": "a" })).toBe(
      "hash-of-checkout",
    );
    expect(ruleHashOf).toHaveBeenCalledWith({ "charter-paths.ts": "a" });
  });

  it("throws a judge error that names the differing source, and hashes nothing", async () => {
    vi.mocked(ruleFilesOf).mockResolvedValue({ "charter-paths.ts": "a" });
    vi.mocked(ruleHashOf).mockClear();
    await expect(
      checkedRule(FS, "/repo", { "charter-paths.ts": "b" }),
    ).rejects.toThrow(JudgeError);
    await expect(
      checkedRule(FS, "/repo", { "charter-paths.ts": "b" }),
    ).rejects.toThrow(/charter-paths\.ts/);
    expect(ruleHashOf).not.toHaveBeenCalled();
  });
});
