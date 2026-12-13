import { featureEnabled } from "./features.js";
import type { Catalog, Environment } from "./types.js";

export const backstageAfterConfigFlag = "backstage-after-config";

const backstageComponent = "kore-platform-backstage";

const componentsBackstageWaitsFor = [
  "kore-platform-config",
  "kore-platform-dns",
];

export function withBackstageAfterConfig(
  catalog: Catalog,
  environment: Pick<Environment, "features">,
): Catalog {
  if (!featureEnabled(environment, backstageAfterConfigFlag)) {
    return catalog;
  }
  return {
    ...catalog,
    components: catalog.components.map((component) =>
      component.name === backstageComponent
        ? {
            ...component,
            dependencies: [
              ...component.dependencies,
              ...componentsBackstageWaitsFor,
            ],
          }
        : component,
    ),
  };
}
