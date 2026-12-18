export type SecretRole = "read" | "write";

export interface Caller {
  suborg: string;
  roles: readonly SecretRole[];
}

export interface TokenVerifier {
  verify(token: string): Promise<Caller | undefined>;
}

export interface SecretSummary {
  name: string;
  versions: number[];
}

export interface SecretStore {
  write(path: string, value: string): Promise<{ version: number }>;
  list(suborg: string): Promise<SecretSummary[]>;
}

export interface SecretsDependencies {
  verifier: TokenVerifier;
  store: SecretStore;
  log: (line: string) => void;
}

export interface SecretsRequest {
  method: "GET" | "PUT";
  path: string;
  authorization?: string | undefined;
  body?: string | undefined;
}

export interface SecretsResponse {
  status: number;
  body: Record<string, unknown>;
}

type Route =
  | { kind: "write"; suborg: string; service: string; name: string }
  | { kind: "list"; suborg: string };

const writeRoute = /^\/v1\/suborgs\/([^/]+)\/secrets\/([^/]+)\/([^/]+)$/;
const listRoute = /^\/v1\/suborgs\/([^/]+)\/secrets$/;
const nameSegment = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

export function assertNoValueInLogLine(line: string, value: string): void {
  if (value !== "" && line.includes(value)) {
    throw new Error(
      "a log line holds a secret value; remove the value from the log line and log the name and version instead",
    );
  }
}

function matchRoute(request: SecretsRequest): Route | undefined {
  if (request.method === "PUT") {
    const match = writeRoute.exec(request.path);
    return match
      ? {
          kind: "write",
          suborg: match[1]!,
          service: match[2]!,
          name: match[3]!,
        }
      : undefined;
  }
  const match = listRoute.exec(request.path);
  return match ? { kind: "list", suborg: match[1]! } : undefined;
}

function reply(
  deps: SecretsDependencies,
  request: SecretsRequest,
  status: number,
  body: Record<string, unknown>,
  value = "",
): SecretsResponse {
  const line = `${request.method} ${request.path} ${status}`;
  assertNoValueInLogLine(line, value);
  deps.log(line);
  return { status, body };
}

function refusal(
  deps: SecretsDependencies,
  request: SecretsRequest,
  status: number,
  error: string,
): SecretsResponse {
  return reply(deps, request, status, { error });
}

function parseValue(body: string | undefined): string | undefined {
  try {
    const parsed = JSON.parse(body ?? "") as { value?: unknown };
    return typeof parsed.value === "string" && parsed.value !== ""
      ? parsed.value
      : undefined;
  } catch {
    return undefined;
  }
}

async function checkCaller(
  request: SecretsRequest,
  route: Route,
  deps: SecretsDependencies,
): Promise<SecretsResponse | undefined> {
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (token === undefined) {
    return refusal(
      deps,
      request,
      401,
      `No bearer token. Send \`Authorization: Bearer <token>\` with a token issued for suborg \`${route.suborg}\`.`,
    );
  }
  const caller = await deps.verifier.verify(token);
  if (caller === undefined) {
    return refusal(
      deps,
      request,
      401,
      `The token is not known to the secrets API. Send a token issued for suborg \`${route.suborg}\`.`,
    );
  }
  if (caller.suborg !== route.suborg) {
    return refusal(
      deps,
      request,
      403,
      `The token belongs to suborg \`${caller.suborg}\`, not \`${route.suborg}\`. Send a token issued for suborg \`${route.suborg}\`.`,
    );
  }
  const need: SecretRole = route.kind === "write" ? "write" : "read";
  if (!caller.roles.includes(need)) {
    return refusal(
      deps,
      request,
      403,
      `The token lacks the ${need} role. Send a token that holds the ${need} role of suborg \`${route.suborg}\`.`,
    );
  }
  return undefined;
}

async function writeSecret(
  request: SecretsRequest,
  route: Extract<Route, { kind: "write" }>,
  deps: SecretsDependencies,
): Promise<SecretsResponse> {
  const { suborg, service, name } = route;
  if (!nameSegment.test(service) || !nameSegment.test(name)) {
    return refusal(
      deps,
      request,
      400,
      `The service and name must be lower-case letters, digits and hyphens, such as billing/api-key. Rename ${service}/${name}.`,
    );
  }
  const value = parseValue(request.body);
  if (value === undefined) {
    return refusal(
      deps,
      request,
      400,
      'The body must be JSON with a non-empty `value` string, such as {"value":"..."}. Send the value in the request body, never in the URL.',
    );
  }
  try {
    const { version } = await deps.store.write(
      `${suborg}/${service}/${name}`,
      value,
    );
    return reply(deps, request, 200, { suborg, service, name, version }, value);
  } catch {
    return reply(
      deps,
      request,
      502,
      {
        error:
          "The store did not accept the write. Check the store's health, then send the value again.",
      },
      value,
    );
  }
}

export async function handleSecretsRequest(
  request: SecretsRequest,
  deps: SecretsDependencies,
): Promise<SecretsResponse> {
  const route = matchRoute(request);
  if (route === undefined) {
    return refusal(
      deps,
      request,
      404,
      `No route for ${request.method} ${request.path}. Use PUT /v1/suborgs/<suborg>/secrets/<service>/<name> to write, or GET /v1/suborgs/<suborg>/secrets to list.`,
    );
  }
  const refused = await checkCaller(request, route, deps);
  if (refused !== undefined) {
    return refused;
  }
  if (route.kind === "list") {
    const secrets = await deps.store.list(route.suborg);
    return reply(deps, request, 200, { secrets });
  }
  return writeSecret(request, route, deps);
}
