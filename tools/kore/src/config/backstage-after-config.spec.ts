import { expect, test } from "vitest";
import {
  backstageAfterConfigFlag,
  withBackstageAfterConfig,
} from "./backstage-after-config.js";
import { loadRepository } from "./config.js";
import { orderedComponents } from "./order.js";
import type { Catalog } from "./types.js";

const backstage = "kore-platform-backstage";

const mainBackstageDependencies = [
  "kore-platform-keycloak",
  "keycloak-provider",
  "kore-postgresql-api",
  "kore-crossplane-functions",
];

function dependenciesOf(catalog: Catalog, name: string): string[] {
  return (
    catalog.components.find((component) => component.name === name)
      ?.dependencies ?? []
  );
}

function dependenciesExceptBackstage(catalog: Catalog): [string, string[]][] {
  return catalog.components
    .filter((component) => component.name !== backstage)
    .map((component) => [component.name, component.dependencies]);
}

test("with the flag on, kore-platform-backstage also waits for kore-platform-config and kore-platform-dns", async () => {
  const repository = await loadRepository("nonprod");
  const catalog = withBackstageAfterConfig(repository.catalog, {
    features: { [backstageAfterConfigFlag]: true },
  });

  expect(dependenciesOf(catalog, backstage)).toEqual([
    ...mainBackstageDependencies,
    "kore-platform-config",
    "kore-platform-dns",
  ]);
});

test("with the flag on, the install order places both before kore-platform-backstage and orders every component", async () => {
  const repository = await loadRepository("nonprod");
  const catalog = withBackstageAfterConfig(repository.catalog, {
    features: { [backstageAfterConfigFlag]: true },
  });
  const order = orderedComponents(catalog).map(({ name }) => name);

  expect(order).toHaveLength(catalog.components.length);
  expect(order.indexOf("kore-platform-config")).toBeLessThan(
    order.indexOf(backstage),
  );
  expect(order.indexOf("kore-platform-dns")).toBeLessThan(
    order.indexOf(backstage),
  );
});

test("with the flag on, no other component's dependencies change", async () => {
  const repository = await loadRepository("nonprod");
  const catalog = withBackstageAfterConfig(repository.catalog, {
    features: { [backstageAfterConfigFlag]: true },
  });

  expect(dependenciesExceptBackstage(catalog)).toEqual(
    dependenciesExceptBackstage(repository.catalog),
  );
});

test("with the flag off, the catalog is returned as main gives it", async () => {
  const repository = await loadRepository("nonprod");

  expect(
    withBackstageAfterConfig(repository.catalog, {
      features: { [backstageAfterConfigFlag]: false },
    }),
  ).toEqual(repository.catalog);
});

test("a repository loaded for nonprod with the flag off keeps main's dependencies for kore-platform-backstage", async () => {
  const repository = await loadRepository("nonprod");

  expect(dependenciesOf(repository.catalog, backstage)).toEqual(
    mainBackstageDependencies,
  );
});

test("an environment that does not declare the flag keeps main's dependencies for kore-platform-backstage", async () => {
  const repository = await loadRepository("local");
  const catalog = withBackstageAfterConfig(repository.catalog, {});

  expect(dependenciesOf(catalog, backstage)).toEqual(mainBackstageDependencies);
});
