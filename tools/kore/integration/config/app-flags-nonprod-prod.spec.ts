import { expect, test } from "vitest";
import { appliedFlags, loadRepository } from "../../src/config/index.js";

test.each(["nonprod", "prod"])(
  "app-delivery of the real catalog applies to %s, so an overlay may name it",
  async (environment) => {
    const repository = await loadRepository("local");
    expect(appliedFlags(repository.flags, environment)).toContain(
      "app-delivery",
    );
  },
);

test.each(["nonprod", "prod"])(
  "golden-path-app-images, app-image-trust and suborg-image-policy of the real catalog stay out of %s, so no overlay can name them there",
  async (environment) => {
    const repository = await loadRepository("local");
    const applied = appliedFlags(repository.flags, environment);
    expect(applied).not.toContain("golden-path-app-images");
    expect(applied).not.toContain("app-image-trust");
    expect(applied).not.toContain("suborg-image-policy");
  },
);

test.each(["nonprod", "prod"])(
  "the registry flags of the real catalog stay off in %s, so no tailnet or trust wiring turns on there",
  async (environment) => {
    const repository = await loadRepository("local");
    const applied = appliedFlags(repository.flags, environment);
    expect(applied).not.toContain("registry-tailnet-forward");
    expect(applied).not.toContain("k3s-registry-trust");
  },
);
