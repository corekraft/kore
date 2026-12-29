import { spiffeId } from "./identity.js";
import type { NamedClientRequest } from "./identity-named-clients.js";

export interface AgentClientRequest extends NamedClientRequest {
  clientId: string;
  audience?: string;
  suborg?: string;
}

export interface AgentClientRequests {
  requests: AgentClientRequest[];
  errors: string[];
}

const dnsLabel = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;
const maxLabelLength = 63;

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
  audience,
  suborg,
}: {
  trustDomain: string;
  environment: string;
  roles: string[];
  audience?: string;
  suborg?: string;
}): AgentClientRequests {
  const environmentProblem = labelProblem("environment", environment);
  if (environmentProblem !== undefined) {
    return { requests: [], errors: [environmentProblem] };
  }
  if (suborg !== undefined) {
    const suborgProblem = labelProblem("suborg", suborg);
    if (suborgProblem !== undefined) {
      return { requests: [], errors: [suborgProblem] };
    }
  }

  const requests: AgentClientRequest[] = [];
  const errors: string[] = [];
  for (const role of [...new Set(roles)].sort()) {
    const problem = labelProblem("agent role", role);
    if (problem !== undefined) {
      errors.push(problem);
      continue;
    }
    const name = `agent-${environment}-${role}`;
    if (name.length > maxLabelLength) {
      errors.push(
        `The agent role "${role}" gives the client the name "${name}", which is ${name.length} characters. A client name holds at most ${maxLabelLength} characters. Use a shorter agent role name.`,
      );
      continue;
    }
    requests.push({
      name,
      clientId: idOf(trustDomain, environment, role),
      credential: "client-secret",
      roles: [],
      ...(audience === undefined ? {} : { audience }),
      ...(suborg === undefined ? {} : { suborg }),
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
