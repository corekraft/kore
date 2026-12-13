import { featureEnabled, overlayMirrorValuesFlag } from "./features.js";
import type { Environment } from "./types.js";

const componentValuesOnMain = ["kore-image-policy", "sealed-secrets"];

export function gateOverlayMirrorValues(environment: Environment): Environment {
  if (
    environment.features?.[overlayMirrorValuesFlag] === undefined ||
    featureEnabled(environment, overlayMirrorValuesFlag)
  ) {
    return environment;
  }
  const gated: Environment = { ...environment };
  delete gated.platformMirror;
  delete gated.enrollmentExemptions;
  delete gated.componentSources;
  if (environment.componentValues) {
    gated.componentValues = Object.fromEntries(
      Object.entries(environment.componentValues).filter(([component]) =>
        componentValuesOnMain.includes(component),
      ),
    );
  }
  return gated;
}
