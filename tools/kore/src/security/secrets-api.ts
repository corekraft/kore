import {
  checkDrillValueHash,
  describeDrillValueRefusal,
  describeMissingFacts,
  firstValueMissing,
  madeUpNameRefusal,
  madeUpWritePasses,
  noDrillValueHash,
  type DrillValueHashPort,
  type FirstValueFactsPort,
} from "./secrets-first-value-gate.js";
import { SECRETS_API_FLAG } from "./secrets-openbao-store.js";
import type { RestorableBackupPort } from "./secrets-restorable-backup.js";
import {
  matchRoute,
  type Route,
  type WriteRoute,
} from "./secrets-api-route.js";
import { deleteSecret } from "./secrets-api-delete.js";
import { refuseBadName, reply } from "./secrets-api-reply.js";
import { failureCauseOf } from "./secrets-server-failure.js";
import {
  isReservedName,
  reservedServiceRefusal,
  reservedSuborgRefusal,
} from "./secrets-token-request.js";

export { assertNoValueInLogLine } from "./secrets-api-reply.js";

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
  madeUpValues?: (() => boolean) | undefined;
  environment: string;
  firstValue: FirstValueFactsPort;
  drillValueHash?: DrillValueHashPort | undefined;
  restorableBackup: RestorableBackupPort;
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

async function refuseUnlessDrillValueHashMatches(
  request: SecretsRequest,
  deps: SecretsDependencies,
  value: string,
): Promise<SecretsResponse | undefined> {
  const check = await checkDrillValueHash(
    deps.drillValueHash ?? noDrillValueHash,
    deps.environment,
    value,
  );
  if (check === "matches") {
    return undefined;
  }
  return reply(
    deps,
    request,
    409,
    { error: describeDrillValueRefusal(check) },
    value,
  );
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
  if (isReservedName(service)) {
    return reply(deps, request, 400, { error: reservedServiceRefusal });
  }
  const value = parseValue(request.body);
  if (value === undefined) {
    return reply(deps, request, 400, {
      error:
        'The body must be JSON with a non-empty `value` string, such as {"value":"..."}. Send the value in the request body, never in the URL.',
    });
  }
  const madeUpRefused = madeUpNameRefusal(name, value);
  if (madeUpRefused !== undefined) {
    return reply(deps, request, 400, { error: madeUpRefused }, value);
  }
  const missing = await firstValueMissing(deps.firstValue, deps.environment);
  const madeUpPasses = madeUpWritePasses(
    name,
    value,
    deps.madeUpValues?.() === true,
  );
  if (missing.length > 0 && !madeUpPasses) {
    return reply(
      deps,
      request,
      409,
      { error: describeMissingFacts(missing) },
      value,
    );
  }
  const drillRefused = await refuseUnlessDrillValueHashMatches(
    request,
    deps,
    value,
  );
  if (drillRefused !== undefined) {
    return drillRefused;
  }
  try {
    const { version } = await deps.store.write(
      `${suborg}/${service}/${name}`,
      value,
    );
    return reply(deps, request, 200, { suborg, service, name, version }, value);
  } catch (error: unknown) {
    deps.log(
      `the write of ${request.path} stopped with ${failureCauseOf(error)}`,
    );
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
  if (isReservedName(route.suborg)) {
    return reply(deps, request, 400, {
      error: reservedSuborgRefusal(route.suborg),
    });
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
