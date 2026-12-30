import type { CurrentKeyIdPort } from "./secrets-first-value-records.js";

export const sealKeyIdVariable = "SECRETS_API_SEAL_KEY_ID";

export function sealKeyIdPort(
  variables: Record<string, string | undefined>,
): CurrentKeyIdPort {
  return {
    async read() {
      const value = variables[sealKeyIdVariable];
      return value === undefined || value === "" ? undefined : value;
    },
  };
}
