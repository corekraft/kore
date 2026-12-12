import { expect, test } from "vitest";
import {
  appliedFlags,
  loadRepository,
  requiredFlags,
} from "../../src/config/index.js";

const appFlags = [
  "golden-path-app-images",
  "app-delivery",
  "app-image-trust",
  "suborg-image-policy",
];

test.each(["nonprod", "prod"])(
  "the four app image and delivery flags of the real catalog apply to %s, so an overlay may name them",
  async (environment) => {
    const repository = await loadRepository("local");
    const applied = appliedFlags(repository.flags, environment);
    for (const name of appFlags) {
      expect(applied).toContain(name);
    }
  },
);

test.each(["nonprod", "prod"])(
  "the prerequisites of each app flag in the real catalog also apply to %s, so the flag can be turned on there",
  async (environment) => {
    const repository = await loadRepository("local");
    const applied = appliedFlags(repository.flags, environment);
    for (const name of appFlags) {
      for (const needed of requiredFlags(repository.flags, name)) {
        expect(applied).toContain(needed);
      }
    }
  },
);

test.each(["nonprod", "prod"])(
  "the registry flags stay off in %s in the real catalog, so no tailnet or trust wiring turns on there",
  async (environment) => {
    const repository = await loadRepository("local");
    const applied = appliedFlags(repository.flags, environment);
    expect(applied).not.toContain("registry-tailnet-forward");
    expect(applied).not.toContain("k3s-registry-trust");
  },
);
