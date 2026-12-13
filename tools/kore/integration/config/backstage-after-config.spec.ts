import { expect, test } from "vitest";
import {
  loadRepository,
  orderedComponents,
  withBackstageAfterConfig,
} from "../../src/config/index.js";

const mainBackstageDependencies = [
  "kore-platform-keycloak",
  "keycloak-provider",
  "kore-postgresql-api",
  "kore-crossplane-functions",
];

test("a repository loaded for nonprod, where backstage-after-config is on, lists kore-platform-config and kore-platform-dns after main's dependencies for kore-platform-backstage", async () => {
  const repository = await loadRepository("nonprod");
  const backstage = repository.catalog.components.find(
    (component) => component.name === "kore-platform-backstage",
  );

  expect(backstage?.dependencies).toEqual([
    ...mainBackstageDependencies,
    "kore-platform-config",
    "kore-platform-dns",
  ]);
});

test("with the flag on for nonprod, kore-platform-backstage installs after kore-platform-config and kore-platform-dns, and no cycle stops the order", async () => {
  const repository = await loadRepository("nonprod");
  const catalog = withBackstageAfterConfig(repository.catalog, {
    features: { "backstage-after-config": true },
  });
  const order = orderedComponents(catalog).map(({ name }) => name);

  expect(order).toHaveLength(catalog.components.length);
  expect(order.indexOf("kore-platform-config")).toBeLessThan(
    order.indexOf("kore-platform-backstage"),
  );
  expect(order.indexOf("kore-platform-dns")).toBeLessThan(
    order.indexOf("kore-platform-backstage"),
  );
});
