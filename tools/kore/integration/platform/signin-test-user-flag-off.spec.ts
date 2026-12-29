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

for (const environment of environments) {
  test(`with the flag off, ${environment} does not enable the sign-in test user chart and declares its flag false`, async () => {
    const current = await loadRepository(environment);
    expect(current.catalog.components.map(({ name }) => name)).toContain(
      chartComponent,
    );

    expect(enabledComponents(current)).not.toContain(chartComponent);
    expect(current.environment.features?.[chartFlag]).toBe(false);

    const flagOn: Repository = {
      ...current,
      environment: {
        ...current.environment,
        features: { ...current.environment.features, [chartFlag]: true },
      },
    };
    expect(enabledComponents(flagOn)).toContain(chartComponent);
  });
}
