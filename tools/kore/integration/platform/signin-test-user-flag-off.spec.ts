import { expect, test } from "vitest";
import {
  featureEnabled,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";

const chartComponent = "kore-signin-test-user";
const chartFlag = "signin-test-user-proof";
const environments = [
  "local",
  "nonprod",
  "prod",
  "vps",
  "managed-example",
] as const;

function enabledComponents(repository: Repository): string[] {
  return repository.catalog.components
    .filter(
      (component) =>
        component.featureFlag === undefined ||
        featureEnabled(repository.environment, component.featureFlag),
    )
    .map((component) => component.name)
    .sort();
}

function beforeTheChart(repository: Repository): Repository {
  const features = { ...repository.environment.features };
  delete features[chartFlag];
  return {
    ...repository,
    catalog: {
      ...repository.catalog,
      components: repository.catalog.components.filter(
        ({ name }) => name !== chartComponent,
      ),
    },
    environment: { ...repository.environment, features },
  };
}

for (const environment of environments) {
  test(`with the flag off, ${environment} does not enable the sign-in test user chart and declares its flag false`, async () => {
    const current = await loadRepository(environment);
    expect(current.catalog.components.map(({ name }) => name)).toContain(
      chartComponent,
    );

    expect(enabledComponents(current)).not.toContain(chartComponent);
    expect(current.environment.features?.[chartFlag]).toBe(false);
  });

  test(`with the flag off, ${environment} enables the same components and holds the same flags as the state the loader gives without the chart, plus the flag as false`, async () => {
    const current = await loadRepository(environment);
    const before = beforeTheChart(current);

    expect(enabledComponents(current)).toEqual(enabledComponents(before));
    expect(current.environment.features).toEqual({
      ...before.environment.features,
      [chartFlag]: false,
    });
  });
}
