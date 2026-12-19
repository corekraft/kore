import { spiffeId } from "./identity.js";
import type { NamedClientRequest } from "./identity-named-clients.js";

export interface AgentClientRequests {
  requests: NamedClientRequest[];
  errors: string[];
}

const dnsLabel = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

export function agentClientId({
  trustDomain,
  environment,
  role,
}: {
  trustDomain: string;
  environment: string;
  role: string;
}): string {
  const problem =
    labelProblem("environment", environment) ??
    labelProblem("agent role", role);
  if (problem !== undefined) {
    throw new Error(problem);
  }
  return idOf(trustDomain, environment, role);
}

export function agentClientRequests({
  trustDomain,
  environment,
  roles,
}: {
  trustDomain: string;
  environment: string;
  roles: string[];
}): AgentClientRequests {
  const environmentProblem = labelProblem("environment", environment);
  if (environmentProblem !== undefined) {
    return { requests: [], errors: [environmentProblem] };
  }

  const requests: NamedClientRequest[] = [];
  const errors: string[] = [];
  for (const role of [...new Set(roles)].sort()) {
    const problem = labelProblem("agent role", role);
    if (problem !== undefined) {
      errors.push(problem);
      continue;
    }
    requests.push({
      name: idOf(trustDomain, environment, role),
      credential: "client-secret",
      roles: [],
    });
  }
  return { requests, errors };
}

function idOf(trustDomain: string, environment: string, role: string): string {
  return spiffeId(trustDomain, `agents--${environment}`, role);
}

function labelProblem(kind: string, value: string): string | undefined {
  if (dnsLabel.test(value)) {
    return undefined;
  }
  return `The ${kind} "${value}" is not a lowercase DNS label. Use up to 63 lowercase letters, digits and hyphens, starting and ending with a letter or digit.`;
}
