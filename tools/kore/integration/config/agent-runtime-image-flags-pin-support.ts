import type { Pin } from "./agent-runtime-image-flags-support.js";

export function checkAnyPinExists(pins: readonly Pin[]): void {
  if (pins.length === 0) {
    throw new Error(
      "No values file in any environment pins the agent-runtime service image. To fix: add an agent-runtime/service@sha256:<digest> or agent-runtime-service@sha256:<digest> image pin to a values file of an environment, then rerun this spec.",
    );
  }
}

export function checkFlagFileHasPin(
  flagFile: string,
  environment: string,
  pins: readonly Pin[],
): Pin[] {
  const environmentPins = pins.filter((pin) =>
    pin.file.startsWith(`infra/environments/${environment}/values/`),
  );
  if (environmentPins.length === 0) {
    throw new Error(
      `${flagFile} exists, but no values file of ${environment} pins the agent-runtime service image. To fix: add the service image pin to a values file of ${environment}, or remove ${flagFile}.`,
    );
  }
  return environmentPins;
}
