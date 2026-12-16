import type { ActivationCell, ActivationSource } from "./activation.js";

export function createFakeActivationSource(
  fixtures: Record<string, ActivationCell[]>,
): ActivationSource {
  return {
    cells(service) {
      const found = Object.hasOwn(fixtures, service)
        ? fixtures[service]
        : undefined;
      return structuredClone(found ?? []);
    },
  };
}
