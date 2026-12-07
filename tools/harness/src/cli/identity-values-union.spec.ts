import { describe, expect, it } from "vitest";
import type { IdentityContext, IdentitySplit } from "./identity-check.js";
import { unionSplit } from "./identity-values.js";

const context: IdentityContext = {
  base: "a".repeat(40),
  head: "b".repeat(40),
  readBlob: () => "",
};

const only = (paths: string[]): IdentitySplit => ({
  proven: () => new Set(paths),
});

describe("unionSplit proves what any of its splits proves", () => {
  it("returns the union of the proven paths of each split", () => {
    const union = unionSplit(
      only(["infra/catalog/components.yaml"]),
      only(["infra/observability/config/values-alerts.yaml"]),
    );
    expect([...union.proven([], context)].sort()).toEqual([
      "infra/catalog/components.yaml",
      "infra/observability/config/values-alerts.yaml",
    ]);
  });

  it("proves nothing when no split proves anything", () => {
    expect([...unionSplit(only([])).proven([], context)]).toEqual([]);
  });
});
