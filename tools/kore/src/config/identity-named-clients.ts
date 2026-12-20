export interface NamedClientRequest {
  name: string;
  credential: string;
  roles: string[];
}

export interface NamedClient {
  name: string;
  credential: string;
  roles: string[];
}

export interface NamedClients {
  clients: NamedClient[];
  errors: string[];
}

const credentialModes = ["federated-jwt", "client-secret", "device-code"];

export function namedClients({
  requests,
  allowedRoles,
}: {
  requests: NamedClientRequest[];
  allowedRoles: string[];
}): NamedClients {
  const errors: string[] = [];
  const refused = new Set<string>();
  const clientByName = new Map<string, NamedClient>();

  for (const request of requests) {
    const problems = requestProblems(request, allowedRoles);
    if (problems.length > 0) {
      errors.push(...problems);
      refused.add(request.name);
      continue;
    }
    const client = clientOf(request);
    const seen = clientByName.get(client.name);
    if (seen === undefined) {
      clientByName.set(client.name, client);
    } else if (!sameClient(seen, client) && !refused.has(client.name)) {
      errors.push(
        `The client "${client.name}" is requested more than once with different settings. Keep one request for "${client.name}", or give each client its own name.`,
      );
      refused.add(client.name);
    }
  }

  const clients = [...clientByName.values()]
    .filter((client) => !refused.has(client.name))
    .sort(byName);
  return { clients, errors };
}

function requestProblems(
  request: NamedClientRequest,
  allowedRoles: string[],
): string[] {
  const problems: string[] = [];
  if (!credentialModes.includes(request.credential)) {
    problems.push(
      `No credential mode named "${request.credential}" for the client "${request.name}". Use one of the three modes: ${credentialModes.join(", ")}.`,
    );
  }
  for (const role of uniqueSorted(request.roles)) {
    if (!allowedRoles.includes(role)) {
      problems.push(
        `The client "${request.name}" asks for the role "${role}", which is not allowed. The allowed roles are ${listOf(allowedRoles)}. Use one of the allowed roles, or ask the owner of the product to add the role.`,
      );
    }
  }
  return problems;
}

function clientOf(request: NamedClientRequest): NamedClient {
  return {
    name: request.name,
    credential: request.credential,
    roles: uniqueSorted(request.roles),
  };
}

function sameClient(a: NamedClient, b: NamedClient): boolean {
  return (
    a.credential === b.credential &&
    JSON.stringify(a.roles) === JSON.stringify(b.roles)
  );
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort();
}

function listOf(values: string[]): string {
  return values.length > 0 ? uniqueSorted(values).join(", ") : "none";
}

function byName(a: NamedClient, b: NamedClient): number {
  if (a.name === b.name) {
    return 0;
  }
  return a.name < b.name ? -1 : 1;
}
