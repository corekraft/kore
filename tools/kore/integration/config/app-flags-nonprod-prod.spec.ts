import { expect, test } from "vitest";
import {
  appliedFlags,
  flagEntry,
  flagManifestErrors,
  loadRepository,
} from "../../src/config/index.js";

test.each(["portal-staged-install", "golden-path-signin-after-portal"])(
  "%s of the real catalog applies to local, vps, managed-example, nonprod and prod, in that order, so an overlay may name it in nonprod and prod",
  async (name) => {
    const { flags } = await loadRepository("local");
    expect(flagEntry(flags, name)?.applies).toEqual([
      "local",
      "vps",
      "managed-example",
      "nonprod",
      "prod",
    ]);
  },
);

test.each(["portal-staged-install", "golden-path-signin-after-portal"])(
  "the nonprod overlay declares %s off, so the flag applies there and stays off until a later change turns it on",
  async (name) => {
    const { environment } = await loadRepository("nonprod");
    expect(environment.features?.[name]).toBe(false);
  },
);

test.each(["portal-staged-install", "golden-path-signin-after-portal"])(
  "the nonprod overlay declares %s off, and the prod overlay turns it on",
  async (name) => {
    const nonprod = await loadRepository("nonprod");
    expect(nonprod.environment.features?.[name]).toBe(false);
    const prod = await loadRepository("prod");
    expect(prod.environment.features?.[name]).toBe(true);
  },
);

test.each([
  ["portal-staged-install", "nonprod"],
  ["portal-staged-install", "prod"],
  ["golden-path-signin-after-portal", "nonprod"],
  ["golden-path-signin-after-portal", "prod"],
])(
  "%s turned on in the %s overlay passes the manifest check, because the real catalog applies it there",
  async (name, environment) => {
    const base = await loadRepository("local");
    const repository = {
      ...base,
      environment: {
        ...base.environment,
        name: environment,
        provider: "managed" as const,
        features: { [name]: true },
      },
    };
    expect(flagManifestErrors(repository)).toEqual([]);
  },
);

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
