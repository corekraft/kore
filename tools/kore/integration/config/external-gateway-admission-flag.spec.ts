import { expect, test } from "vitest";
import {
  enabledComponents,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";

const admissionReleases = [
  "kore-external-gateway-admission-templates",
  "kore-external-gateway-admission",
];

async function withFlags(
  features: Record<string, boolean>,
): Promise<Repository> {
  const base = await loadRepository("local");
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, ...features },
    },
  };
}

function handedOverNames(repository: Repository): string[] {
  return enabledComponents(repository).map((component) => component.name);
}

test("with external-gateway-suborg-routes off, the admission policy is not handed over, so the render is the render on main", async () => {
  const repository = await withFlags({
    "external-gateway-suborg-routes": false,
  });
  expect(handedOverNames(repository)).not.toEqual(
    expect.arrayContaining(admissionReleases),
  );
});

test("with external-gateway-suborg-routes on, both admission releases are handed over", async () => {
  const repository = await withFlags({
    "service-listener-sets": true,
    "external-gateway": true,
    "external-gateway-suborg-routes": true,
  });
  expect(handedOverNames(repository)).toEqual(
    expect.arrayContaining(admissionReleases),
  );
});
