import { expect, test } from "vitest";
import {
  featureEnabled,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";

const component = "kore-image-digest-check";
const flag = "image-digest-check";

function enabledComponents(repository: Repository): string[] {
  return repository.catalog.components
    .filter(
      (candidate) =>
        candidate.featureFlag === undefined ||
        featureEnabled(repository.environment, candidate.featureFlag),
    )
    .map((candidate) => candidate.name)
    .sort();
}

test("with the flag off, the local delivery enables the same components as without the image digest check", async () => {
  const current = await loadRepository("local");
  expect(current.catalog.components.map(({ name }) => name)).toContain(
    component,
  );
  expect(current.environment.features?.[flag]).toBe(false);
  expect(enabledComponents(current)).not.toContain(component);

  const withoutCheck: Repository = {
    ...current,
    catalog: {
      ...current.catalog,
      components: current.catalog.components.filter(
        (candidate) => candidate.name !== component,
      ),
    },
  };
  expect(enabledComponents(current)).toEqual(enabledComponents(withoutCheck));
});
