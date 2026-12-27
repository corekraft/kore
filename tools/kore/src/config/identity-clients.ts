import { agentClientId } from "./identity-agent-clients.js";
import { spiffeId } from "./identity.js";
import type { ScopeManifest } from "./identity-scopes.js";

export interface ServiceRecord {
  name: string;
  manifest: ScopeManifest;
}

export interface IdentityClient {
  clientId: string;
  scopes: string[];
}

export interface CallerClients {
  clients: IdentityClient[];
  errors: string[];
}

export function callerClients({
  services,
  environment,
  trustDomain,
  agentRoles = [],
}: {
  services: ServiceRecord[];
  environment: string;
  trustDomain: string;
  agentRoles?: string[];
}): CallerClients {
  const scopesByCaller = scopesOfCallers(services);
  const recordByName = new Map(
    services.map((service) => [service.name, service]),
  );
  const clients: IdentityClient[] = [];
  const errors: string[] = [];
  const callers = [...scopesByCaller].sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [caller, scopes] of callers) {
    const record = recordByName.get(caller);
    if (agentRoles.includes(caller)) {
      if (record !== undefined) {
        errors.push(
          `The caller "${caller}" is both an agent role and a service. Remove the service named "${caller}", or remove "${caller}" from agentRoles.`,
        );
        continue;
      }
      clients.push({
        clientId: agentClientId({ trustDomain, environment, role: caller }),
        scopes: [...scopes].sort(),
      });
      continue;
    }
    if (record === undefined) {
      errors.push(
        `The caller "${caller}" has no record. Add a service named "${caller}", or remove the grants that name "${caller}".`,
      );
      continue;
    }
    clients.push({
      clientId: spiffeId(
        trustDomain,
        `${record.name}--${environment}`,
        record.name,
      ),
      scopes: [...scopes].sort(),
    });
  }

  clients.sort(byClientId);
  return { clients, errors };
}

function scopesOfCallers(services: ServiceRecord[]): Map<string, Set<string>> {
  const scopesByCaller = new Map<string, Set<string>>();
  for (const service of services) {
    for (const component of Object.values(service.manifest.spec.components)) {
      for (const grant of component.grants ?? []) {
        const scopes = scopesByCaller.get(grant.caller) ?? new Set<string>();
        for (const scope of grant.scopes) {
          scopes.add(scope);
        }
        scopesByCaller.set(grant.caller, scopes);
      }
    }
  }
  return scopesByCaller;
}

function byClientId(a: IdentityClient, b: IdentityClient): number {
  if (a.clientId === b.clientId) {
    return 0;
  }
  return a.clientId < b.clientId ? -1 : 1;
}
