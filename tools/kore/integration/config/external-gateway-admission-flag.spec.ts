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

const gatewayFlags = {
  "service-listener-sets": true,
  "external-gateway": true,
};

test.each(admissionReleases)(
  "with external-gateway-suborg-routes off, %s is not handed over, so the render is the render on main",
  async (name) => {
    const repository = await withFlags({
      ...gatewayFlags,
      "external-gateway-suborg-routes": false,
    });
    expect(handedOverNames(repository)).not.toContain(name);
  },
);

test.each(admissionReleases)(
  "with external-gateway-suborg-routes on, %s is handed over",
  async (name) => {
    const repository = await withFlags({
      ...gatewayFlags,
      "external-gateway-suborg-routes": true,
    });
    expect(handedOverNames(repository)).toContain(name);
  },
);
