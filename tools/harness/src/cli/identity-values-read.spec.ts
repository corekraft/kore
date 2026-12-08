import { describe, expect, it, vi } from "vitest";
import type { IdentityContext } from "./identity-check.js";
import { IdentityValuesSplit } from "./identity-values.js";
import {
  layersAt,
  layersOfOthers,
  valuesFlagsOf,
} from "./identity-values-scope.js";

const context: IdentityContext = {
  base: "a".repeat(40),
  head: "b".repeat(40),
  readBlob: () => "",
};

const rules = {
  catalogPath: "infra/catalog/components.yaml",
  scope: vi.fn(() => undefined),
  valuesFlagsOf,
  layersAt,
  layersOfOthers,
  featureSetArgs: () => [],
  identicalModuloBaseNoise: () => true,
};

const render = {
  renderLayers: vi.fn(() => ""),
  templateFlags: vi.fn((): readonly string[] => []),
};

describe("IdentityValuesSplit reports only a missing file as unreadable and rethrows the rest", () => {
  it("rethrows a failure that is not git reporting a missing path", () => {
    const split = new IdentityValuesSplit(
      render,
      () => {
        throw new Error("spawn git ENOENT");
      },
      rules,
      () => false,
    );
    expect(() => split.proven([], context)).toThrow("spawn git ENOENT");
  });
});
