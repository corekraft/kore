import { featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

export const postgresqlImageMirrorFlag = "postgresql-image-mirror";

export function platformMirrorArgs(
  environment: Environment,
  component: string,
): string[] {
  if (
    component !== "kore-postgresql-api" ||
    !featureEnabled(environment, postgresqlImageMirrorFlag) ||
    !environment.platformMirror
  ) {
    return [];
  }
  return [
    "--set-string",
    `platform.mirror.repository=${environment.platformMirror}`,
  ];
}
