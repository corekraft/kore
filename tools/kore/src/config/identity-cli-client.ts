import type { NamedClientRequest } from "./identity-named-clients.js";

export interface KoreCliClientRequests {
  requests: NamedClientRequest[];
  errors: string[];
}

const dnsLabel = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

export function koreCliClientRequests({
  environment,
}: {
  environment: string;
}): KoreCliClientRequests {
  if (!dnsLabel.test(environment)) {
    return {
      requests: [],
      errors: [
        `The environment "${environment}" is not a lowercase DNS label. Use up to 63 lowercase letters, digits and hyphens, starting and ending with a letter or digit.`,
      ],
    };
  }
  return {
    requests: [{ name: "kore-cli", credential: "device-code", roles: [] }],
    errors: [],
  };
}
