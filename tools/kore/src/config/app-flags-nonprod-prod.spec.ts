import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { appliedFlags, requiredFlags } from "./flag-manifest.js";
import type { FlagManifest } from "./types.js";

const catalog = JSON.parse(
  readFileSync(
    new URL("../../../../infra/catalog/flags.yaml", import.meta.url),
    "utf8",
  ),
) as FlagManifest;

const appFlags = [
  "golden-path-app-images",
  "app-delivery",
  "app-image-trust",
  "suborg-image-policy",
];

test.each(["nonprod", "prod"])(
  "the four app image and delivery flags apply to %s, so an overlay may name them",
  (environment) => {
    const applied = appliedFlags(catalog, environment);
    for (const name of appFlags) {
      expect(applied).toContain(name);
    }
  },
);

test.each(["nonprod", "prod"])(
  "the prerequisites of each app flag also apply to %s, so the flag can be turned on there",
  (environment) => {
    const applied = appliedFlags(catalog, environment);
    for (const name of appFlags) {
      for (const needed of requiredFlags(catalog, name)) {
        expect(applied).toContain(needed);
      }
    }
  },
);

test.each(["nonprod", "prod"])(
  "the registry flags stay off in %s, so no tailnet or trust wiring turns on there",
  (environment) => {
    const applied = appliedFlags(catalog, environment);
    expect(applied).not.toContain("registry-tailnet-forward");
    expect(applied).not.toContain("k3s-registry-trust");
  },
);
