import { expect, test, vi } from "vitest";
import {
  backstageAfterConfigFlag,
  withBackstageAfterConfig,
} from "./backstage-after-config.js";
import { featureEnabled } from "./features.js";
import type { Catalog } from "./types.js";

vi.mock("./features.js", () => ({ featureEnabled: vi.fn() }));

const environment = { features: {} };

const catalog = {
  components: [
    {
      name: "kore-platform-backstage",
      dependencies: ["kore-platform-keycloak"],
    },
    { name: "kore-platform-keycloak", dependencies: [] },
    { name: "kore-platform-config", dependencies: [] },
    { name: "kore-platform-dns", dependencies: [] },
    { name: "kore-otlp-route", dependencies: ["kore-platform-dns"] },
  ],
} as unknown as Catalog;

function dependenciesExceptBackstage(
  components: Catalog["components"],
): [string, string[]][] {
  return components
    .filter((component) => component.name !== "kore-platform-backstage")
    .map((component) => [component.name, component.dependencies]);
}

test("with the flag on, kore-platform-backstage also waits for kore-platform-config and kore-platform-dns", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);

  const result = withBackstageAfterConfig(catalog, environment);

  expect(result.components[0]?.dependencies).toEqual([
    "kore-platform-keycloak",
    "kore-platform-config",
    "kore-platform-dns",
  ]);
});

test("with the flag on, no other component's dependencies change", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);

  const result = withBackstageAfterConfig(catalog, environment);

  expect(dependenciesExceptBackstage(result.components)).toEqual(
    dependenciesExceptBackstage(catalog.components),
  );
});

test("with the flag off, the catalog is returned as it was given", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);

  expect(withBackstageAfterConfig(catalog, environment)).toBe(catalog);
});

test("the function reads the backstage-after-config flag from the environment it is given", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);

  withBackstageAfterConfig(catalog, environment);

  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    backstageAfterConfigFlag,
  );
});
