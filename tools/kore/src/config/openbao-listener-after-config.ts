import { featureEnabled } from "./features.js";
import type { Catalog, Environment } from "./types.js";

export const openbaoListenerAfterConfigFlag = "openbao-listener-tls";

const openbaoComponent = "openbao";
const listenerCertificateComponent = "kore-openbao-listener-certificate";

export function withOpenbaoListenerAfterConfig(
  catalog: Catalog,
  environment: Pick<Environment, "features">,
): Catalog {
  if (!featureEnabled(environment, openbaoListenerAfterConfigFlag)) {
    return catalog;
  }
  return {
    ...catalog,
    components: catalog.components.map((component) =>
      component.name === openbaoComponent
        ? {
            ...component,
            dependencies: [
              ...component.dependencies,
              listenerCertificateComponent,
            ],
          }
        : component,
    ),
  };
}
