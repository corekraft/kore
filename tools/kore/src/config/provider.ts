import type { Environment } from "./types.js";

export function isLocalProvider(
  environment: Pick<Environment, "provider">,
): boolean {
  return environment.provider === "k3d";
}
