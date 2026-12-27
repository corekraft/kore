import { parseAccess } from "./identity-access.js";

export const scopePattern = /^[a-z][a-z0-9]*([:._-][a-z0-9]+)*$/;

export interface Grant {
  caller: string;
  scopes: string[];
}

export interface ScopedComponent {
  scopes: string[];
  grants: Grant[];
}

export interface ScopeComponent {
  access?: unknown;
  scopes?: string[];
  grants?: Grant[];
}

export interface ScopeManifest {
  spec: { components: Record<string, ScopeComponent> };
}

export interface CallDecision {
  allow: boolean;
  reason: string;
}

export function serviceTokenChecksOn(
  features: Record<string, unknown>,
): boolean {
  return features["service-token-checks"] === true;
}

export function scopeErrors({
  file,
  manifest,
}: {
  file: string;
  manifest: ScopeManifest;
}): string[] {
  return Object.entries(manifest.spec.components).flatMap(
    ([name, component]) => {
      const where = `${file}: spec.components.${name}`;
      const scopes = component.scopes ?? [];
      return [
        ...scopeFaults(where, scopes),
        ...noScopesFaults(where, component.access, scopes),
        ...grantFaults(where, scopes, component.grants ?? []),
      ];
    },
  );
}

export function decideCall({
  component,
  caller,
  scope,
}: {
  component: ScopedComponent;
  caller: string;
  scope: string;
}): CallDecision {
  const grants = component.grants.filter((grant) => grant.caller === caller);
  if (grants.length === 0) {
    return {
      allow: false,
      reason: `There is no grant for the caller "${caller}". Add a grant that names "${caller}" to the component.`,
    };
  }
  if (!grants.some((grant) => grant.scopes.includes(scope))) {
    return {
      allow: false,
      reason: `The scope "${scope}" is not granted to "${caller}". Add "${scope}" to the scopes of a grant that names "${caller}".`,
    };
  }
  if (!component.scopes.includes(scope)) {
    return {
      allow: false,
      reason: `The scope "${scope}" is not offered by the component. Add "${scope}" to the scopes of the component.`,
    };
  }
  return {
    allow: true,
    reason: `The caller "${caller}" holds the scope "${scope}".`,
  };
}

function scopeFaults(where: string, scopes: string[]): string[] {
  const faults: string[] = [];
  const seen = new Set<string>();
  for (const scope of scopes) {
    if (!scopePattern.test(scope)) {
      faults.push(
        `${where}.scopes: The scope "${scope}" does not match the scope pattern. Write each scope in lower case, starting with a letter, with segments joined by ":", ".", "_" or "-", such as "orders:read".`,
      );
    } else if (seen.has(scope)) {
      faults.push(
        `${where}.scopes: The scope "${scope}" is repeated. Remove the second "${scope}" entry.`,
      );
    }
    seen.add(scope);
  }
  return faults;
}

function noScopesFaults(
  where: string,
  access: unknown,
  scopes: string[],
): string[] {
  const callers = parseAccess(access).entries.map((entry) => entry.caller);
  const callsOutsideUsers = callers.some(
    (caller) => caller === "system" || caller === "agent",
  );
  if (scopes.length > 0 || !callsOutsideUsers) {
    return [];
  }
  return [
    `${where}.scopes: The component states no scopes, but its access names a system or agent caller. Write the scopes it offers, such as ["orders:read"].`,
  ];
}

function grantFaults(
  where: string,
  scopes: string[],
  grants: Grant[],
): string[] {
  return grants.flatMap((grant) => {
    const faults: string[] = [];
    if (grant.caller === "") {
      faults.push(
        `${where}.grants: A grant has an empty caller. Write the name of the calling service as its caller, such as "billing".`,
      );
    }
    for (const scope of grant.scopes) {
      if (!scopes.includes(scope)) {
        faults.push(
          `${where}.grants: The grant for "${grant.caller}" holds the scope "${scope}", and the component does not offer it. Add "${scope}" to the scopes of the component, or remove it from the grant.`,
        );
      }
    }
    return faults;
  });
}
