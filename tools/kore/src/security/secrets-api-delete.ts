import {
  describeMissingFacts,
  firstValueMissing,
} from "./secrets-first-value-gate.js";
import type { DeleteRoute } from "./secrets-api-route.js";
import { parseVersion, versionRefusal } from "./secrets-api-version.js";
import { refuseBadName, reply } from "./secrets-api-reply.js";
import type {
  SecretsDependencies,
  SecretsRequest,
  SecretsResponse,
} from "./secrets-api.js";
import {
  isReservedName,
  reservedServiceRefusal,
} from "./secrets-token-request.js";
import { failureDetail } from "./secrets-server-failure.js";

const versionReadFailed =
  "Nothing was deleted: the store did not answer the read of the current version. Check the store's health, then send the delete again with the current version in If-Match.";

const deleteNotConfirmed =
  "The store did not confirm the delete, so the secret may or may not be deleted. List the secrets with GET /v1/suborgs/<suborg>/secrets, then send the delete again with the current version in If-Match.";

async function refuseUnlessRestorable(
  request: SecretsRequest,
  route: DeleteRoute,
  deps: SecretsDependencies,
  current: number | undefined,
  expected: number | undefined,
): Promise<SecretsResponse | undefined> {
  const { suborg, service, name } = route;
  const versionRefused = versionRefusal(
    { suborg, service, name },
    request.ifMatch,
    current,
    expected,
  );
  if (versionRefused !== undefined) {
    return reply(deps, request, versionRefused.status, {
      error: versionRefused.error,
    });
  }
  const backup = await deps.restorableBackup.holdsVersion(
    `${suborg}/${service}/${name}`,
    expected!,
  );
  if (!backup.holds) {
    return reply(deps, request, 409, {
      error: `Nothing was deleted. ${backup.reason}`,
    });
  }
  return undefined;
}

function refuseNameOrService(
  request: SecretsRequest,
  route: DeleteRoute,
  deps: SecretsDependencies,
): SecretsResponse | undefined {
  const badName = refuseBadName(request, route, deps);
  if (badName !== undefined) {
    return badName;
  }
  if (isReservedName(route.service)) {
    return reply(deps, request, 400, { error: reservedServiceRefusal });
  }
  return undefined;
}

export async function deleteSecret(
  request: SecretsRequest,
  route: DeleteRoute,
  deps: SecretsDependencies,
): Promise<SecretsResponse> {
  const { suborg, service, name } = route;
  const refusedName = refuseNameOrService(request, route, deps);
  if (refusedName !== undefined) {
    return refusedName;
  }
  const { missing, failedReads } = await firstValueMissing(
    deps.firstValue,
    deps.environment,
  );
  if (missing.length > 0 || failedReads.length > 0) {
    return reply(deps, request, 409, {
      error: describeMissingFacts(missing, "delete", failedReads),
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
  } catch (error: unknown) {
    deps.log(
      `the delete of ${request.path} stopped at the version read with ${failureDetail(error)}`,
    );
    return reply(deps, request, 502, { error: versionReadFailed });
  }
  const refused = await refuseUnlessRestorable(
    request,
    route,
    deps,
    current,
    expected,
  );
  if (refused !== undefined) {
    return refused;
  }
  try {
    await deps.store.delete(path);
  } catch (error: unknown) {
    deps.log(
      `the delete of ${request.path} stopped at the delete with ${failureDetail(error)}`,
    );
    return reply(deps, request, 502, { error: deleteNotConfirmed });
  }
  return reply(deps, request, 200, { suborg, service, name, deleted: true });
}
