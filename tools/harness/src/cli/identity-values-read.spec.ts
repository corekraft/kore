import { describe, expect, it, vi } from "vitest";
import type { IdentityContext } from "./identity-check.js";
import { rulesMocksWith } from "./identity-values.fixtures.js";
import { IdentityValuesSplit, type ValuesRules } from "./identity-values.js";
import { CATALOG_PATH } from "./identity-values-scope.js";

const context: IdentityContext = {
  base: "a".repeat(40),
  head: "b".repeat(40),
  readBlob: () => "",
};

const mocks = rulesMocksWith(undefined);

const rules: ValuesRules = {
  catalogPath: CATALOG_PATH,
  ...mocks,
};

const render = {
  renderLayers: vi.fn(() => ""),
  templateFlags: vi.fn((): readonly string[] => []),
};

describe("IdentityValuesSplit reports only a missing file as unreadable and rethrows the rest", () => {
  it("rethrows a failure that is not git reporting a missing path, before any helper runs", () => {
    const split = new IdentityValuesSplit(
      render,
      () => {
        throw new Error("spawn git ENOENT");
      },
      () => [],
      rules,
      () => false,
    );
    expect(() => split.proven([], context)).toThrow("spawn git ENOENT");
    expect(mocks.scope).not.toHaveBeenCalled();
    expect(mocks.valuesFlagsOf).not.toHaveBeenCalled();
    expect(mocks.layersAt).not.toHaveBeenCalled();
    expect(mocks.layersOfOthers).not.toHaveBeenCalled();
  });
});
