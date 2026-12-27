import type {
  SecretsDependencies,
  SecretsRequest,
  SecretsResponse,
} from "./secrets-api.js";
import type { SecretRoute } from "./secrets-api-route.js";

const nameSegment = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

export function assertNoValueInLogLine(line: string, value: string): void {
  if (value !== "" && line.includes(value)) {
    throw new Error(
      "a log line holds a secret value; remove the value from the log line and log the name and version instead",
    );
  }
}

export function reply(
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

export function refuseBadName(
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
