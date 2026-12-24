import {
  describeMissingFacts,
  firstValueMissing,
  type FirstValueFactsPort,
} from "./secrets-first-value-gate.js";
import { SECRETS_API_FLAG } from "./secrets-openbao-store.js";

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

export interface SecretDeleteStore extends SecretStore {
  currentVersion(path: string): Promise<number | undefined>;
  delete(path: string): Promise<void>;
}

export interface SecretsDependencies {
  verifier: TokenVerifier;
  store: SecretDeleteStore;
  log: (line: string) => void;
  flagOn: () => boolean;
  firstValue: FirstValueFactsPort;
}

export interface SecretsRequest {
  method: "GET" | "PUT" | "DELETE";
  path: string;
  authorization?: string | undefined;
  body?: string | undefined;
  ifMatch?: string | undefined;
}

export interface SecretsResponse {
  status: number;
  body: Record<string, unknown>;
}

type SecretRoute = {
  suborg: string;
  service: string;
  name: string;
};
type WriteRoute = { kind: "write" } & SecretRoute;
type DeleteRoute = { kind: "delete" } & SecretRoute;
type Route = WriteRoute | DeleteRoute | { kind: "list"; suborg: string };

const secretPath = /^\/v1\/suborgs\/([^/]+)\/secrets\/([^/]+)\/([^/]+)$/;
const listPath = /^\/v1\/suborgs\/([^/]+)\/secrets$/;
const nameSegment = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

export function assertNoValueInLogLine(line: string, value: string): void {
  if (value !== "" && line.includes(value)) {
    throw new Error(
      "a log line holds a secret value; remove the value from the log line and log the name and version instead",
    );
  }
}

function matchRoute(request: SecretsRequest): Route | undefined {
  const secret = secretPath.exec(request.path);
  if (secret && request.method === "PUT") {
    return {
      kind: "write",
      suborg: secret[1]!,
      service: secret[2]!,
      name: secret[3]!,
    };
  }
  if (secret && request.method === "DELETE") {
    return {
      kind: "delete",
      suborg: secret[1]!,
      service: secret[2]!,
      name: secret[3]!,
    };
  }
  const list = listPath.exec(request.path);
  return request.method === "GET" && list
    ? { kind: "list", suborg: list[1]! }
    : undefined;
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

function parseValue(body: string | undefined): string | undefined {
  try {
    const { value } = JSON.parse(body ?? "") as { value?: unknown };
    return typeof value === "string" && value !== "" ? value : undefined;
  } catch {
    return undefined;
  }
}

async function checkCaller(
  request: SecretsRequest,
  route: Route,
  deps: SecretsDependencies,
): Promise<SecretsResponse | undefined> {
  const fail = (status: number, error: string) =>
    reply(deps, request, status, { error });
  const token = /^Bearer (.+)$/.exec(request.authorization ?? "")?.[1];
  if (token === undefined) {
    return fail(
      401,
      `No bearer token. Send \`Authorization: Bearer <token>\` with a token issued for suborg \`${route.suborg}\`.`,
    );
  }
  const caller = await deps.verifier.verify(token);
  if (caller === undefined) {
    return fail(
      401,
      `The token is not known to the secrets API. Send a token issued for suborg \`${route.suborg}\`.`,
    );
  }
  if (caller.suborg !== route.suborg) {
    return fail(
      403,
      `The token belongs to suborg \`${caller.suborg}\`, not \`${route.suborg}\`. Send a token issued for suborg \`${route.suborg}\`.`,
    );
  }
  const need: SecretRole = route.kind === "list" ? "read" : "write";
  if (!caller.roles.includes(need)) {
    return fail(
      403,
      `The token lacks the ${need} role. Send a token that holds the ${need} role of suborg \`${route.suborg}\`.`,
    );
  }
  return undefined;
}

function refuseBadName(
  request: SecretsRequest,
  route: SecretRoute,
  deps: SecretsDependencies,
): SecretsResponse | undefined {
  const { service, name } = route;
  if (nameSegment.test(service) && nameSegment.test(name)) {
    return undefined;
  }
  return reply(deps, request, 400, {
    error: `The service and name must be lower-case letters, digits and hyphens, such as billing/api-key. Rename ${service}/${name}.`,
  });
}

async function writeSecret(
  request: SecretsRequest,
  route: WriteRoute,
  deps: SecretsDependencies,
): Promise<SecretsResponse> {
  const { suborg, service, name } = route;
  const badName = refuseBadName(request, route, deps);
  if (badName !== undefined) {
    return badName;
  }
  const value = parseValue(request.body);
  if (value === undefined) {
    return reply(deps, request, 400, {
      error:
        'The body must be JSON with a non-empty `value` string, such as {"value":"..."}. Send the value in the request body, never in the URL.',
    });
  }
  const missing = await firstValueMissing(deps.firstValue);
  if (missing.length > 0) {
    return reply(
      deps,
      request,
      409,
      { error: describeMissingFacts(missing) },
      value,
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

const deleteNotConfirmed =
  "The delete is not confirmed: the store did not answer, so the secret may or may not be deleted. List the secrets with GET /v1/suborgs/<suborg>/secrets, then send the delete again with the current version in If-Match.";

function parseVersion(ifMatch: string): number | undefined {
  const bare = /^"(.*)"$/.exec(ifMatch)?.[1] ?? ifMatch;
  return /^[1-9][0-9]*$/.test(bare) ? Number(bare) : undefined;
}

function refuseVersion(
  request: SecretsRequest,
  route: DeleteRoute,
  deps: SecretsDependencies,
  current: number | undefined,
  expected: number | undefined,
): SecretsResponse | undefined {
  const { suborg, service, name } = route;
  if (expected === undefined) {
    return reply(deps, request, 412, {
      error: `The If-Match header must be the current version number of ${service}/${name}, such as 3, and not \`${request.ifMatch}\`. Read the number with GET /v1/suborgs/${suborg}/secrets, then send the delete again.`,
    });
  }
  if (current === undefined) {
    return reply(deps, request, 412, {
      error: `${service}/${name} has no current version, so no If-Match header can match it. Check the name with GET /v1/suborgs/${suborg}/secrets.`,
    });
  }
  if (expected !== current) {
    return reply(deps, request, 412, {
      error: `The If-Match version does not match the current version of ${service}/${name}. Read the current version with GET /v1/suborgs/${suborg}/secrets, then send the delete again with it.`,
    });
  }
  return undefined;
}

async function deleteSecret(
  request: SecretsRequest,
  route: DeleteRoute,
  deps: SecretsDependencies,
): Promise<SecretsResponse> {
  const { suborg, service, name } = route;
  const badName = refuseBadName(request, route, deps);
  if (badName !== undefined) {
    return badName;
  }
  const missing = await firstValueMissing(deps.firstValue);
  if (missing.length > 0) {
    return reply(deps, request, 409, {
      error: describeMissingFacts(missing, "delete"),
    });
  }
  if (request.ifMatch === undefined) {
    return reply(deps, request, 428, {
      error: `The delete needs an If-Match header with the current version number of ${service}/${name}, such as 3. Read the number with GET /v1/suborgs/${suborg}/secrets, then send the delete again.`,
    });
  }
  const path = `${suborg}/${service}/${name}`;
  const expected = parseVersion(request.ifMatch);
  let current: number | undefined;
  try {
    current = await deps.store.currentVersion(path);
  } catch {
    return reply(deps, request, 502, { error: deleteNotConfirmed });
  }
  const refused = refuseVersion(request, route, deps, current, expected);
  if (refused !== undefined) {
    return refused;
  }
  try {
    await deps.store.delete(path);
  } catch {
    return reply(deps, request, 502, { error: deleteNotConfirmed });
  }
  return reply(deps, request, 200, { suborg, service, name, deleted: true });
}

export async function handleSecretsRequest(
  request: SecretsRequest,
  deps: SecretsDependencies,
): Promise<SecretsResponse> {
  if (!deps.flagOn()) {
    return reply(deps, request, 404, {
      error: `No route for ${request.method} ${request.path}. The secrets API is behind the flag \`${SECRETS_API_FLAG}\`, which is off in this environment, so it writes nothing. Activate \`${SECRETS_API_FLAG}\` with \`harness flag activate\` after its live proof is recorded, then retry.`,
    });
  }
  const route = matchRoute(request);
  if (route === undefined) {
    return reply(deps, request, 404, {
      error: `No route for ${request.method} ${request.path}. Use PUT /v1/suborgs/<suborg>/secrets/<service>/<name> to write, DELETE on the same path with If-Match to remove every version, or GET /v1/suborgs/<suborg>/secrets to list.`,
    });
  }
  const refused = await checkCaller(request, route, deps);
  if (refused !== undefined) {
    return refused;
  }
  if (route.kind === "list") {
    return reply(deps, request, 200, {
      secrets: await deps.store.list(route.suborg),
    });
  }
  if (route.kind === "delete") {
    return deleteSecret(request, route, deps);
  }
  return writeSecret(request, route, deps);
}
