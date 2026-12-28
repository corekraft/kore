import type { SecretRole } from "./secrets-api.js";
import { noFirstValueFacts } from "./secrets-first-value-gate.js";
import { refusesEveryRestorableBackup } from "./secrets-restorable-backup.js";
import { SecretsServerFailure } from "./secrets-server-failure.js";
import type { ServerOptions } from "./secrets-server.js";
import {
  keycloakTokenVerifier,
  type SigningKey,
  type TokenMapping,
} from "./secrets-token-verifier.js";

export type Variables = Record<string, string | undefined>;

export interface SecretsServerDeps {
  readFile: (path: string) => string;
  fetch: (url: string) => Promise<Response>;
  now: () => number;
  log: (line: string) => void;
  openApiPath: string;
}

export interface SecretsServerSettings {
  port: number;
  options: ServerOptions;
}

const defaultPort = 8080;
const defaultServiceTokenFile = "/var/run/secrets/openbao/token";
const maxBodyBytes = 65536;
const keyCacheMilliseconds = 5 * 60 * 1000;
const unknownKeyReadMilliseconds = 30 * 1000;

function needsRead(
  cached: { keys: SigningKey[]; loadedAt: number },
  keyId: string | undefined,
  now: number,
): boolean {
  const age = now - cached.loadedAt;
  if (age >= keyCacheMilliseconds) {
    return true;
  }
  const unknown =
    keyId !== undefined &&
    !cached.keys.some((key) => (key as { kid?: unknown }).kid === keyId);
  return unknown && age >= unknownKeyReadMilliseconds;
}

function requiredSetting(
  variables: Variables,
  name: string,
  chartValue: string,
): string {
  const value = variables[name];
  if (value === undefined || value === "") {
    throw new Error(
      `The setting \`${name}\` is not set. Set the chart value \`${chartValue}\`, which sets it, then restart the server.`,
    );
  }
  return value;
}

function portSetting(variables: Variables): number {
  const raw = variables.SECRETS_API_PORT;
  if (raw === undefined) {
    return defaultPort;
  }
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1 || port > 65535) {
    throw new Error(
      "SECRETS_API_PORT must be a whole number from 1 to 65535. The chart sets it in its pod template and has no chart value for it, so change it in the template, then restart the server.",
    );
  }
  return port;
}

function flagSetting(variables: Variables): () => boolean {
  const value = variables.SECRETS_API_FLAG ?? "off";
  if (value !== "on" && value !== "off") {
    throw new Error(
      `SECRETS_API_FLAG must be \`on\` or \`off\`, not "${value}". Set the chart value \`flag\`, which sets it, to on or off, then restart the server.`,
    );
  }
  return () => value === "on";
}

function mappingRow(row: unknown, number: number): TokenMapping {
  if (typeof row !== "object" || row === null) {
    throw new Error(
      `row ${number} of the mapping file is not an object. Write it as an object with a suborg, a group or client, and roles, then restart the server.`,
    );
  }
  const record = row as Record<string, unknown>;
  if (typeof record.suborg !== "string" || record.suborg === "") {
    throw new Error(
      `row ${number} of the mapping file names no suborg. Add a suborg name such as acme to row ${number}, then restart the server.`,
    );
  }
  const hasGroup = record.group !== undefined;
  const hasClient = record.client !== undefined;
  if (
    hasGroup === hasClient ||
    (hasGroup && typeof record.group !== "string") ||
    (hasClient && typeof record.client !== "string")
  ) {
    throw new Error(
      `row ${number} must name exactly one of \`group\` or \`client\`, as a text value. Keep one of them in row ${number}, then restart the server.`,
    );
  }
  const roles = record.roles;
  if (
    !Array.isArray(roles) ||
    roles.length === 0 ||
    !roles.every((role) => role === "read" || role === "write")
  ) {
    throw new Error(
      `The roles of row ${number} must be read or write. Set roles to a list that holds read, write or both, then restart the server.`,
    );
  }
  const base = { suborg: record.suborg, roles: roles as SecretRole[] };
  if (typeof record.group === "string") {
    return { ...base, group: record.group };
  }
  return { ...base, client: record.client as string };
}

function mappingText(deps: SecretsServerDeps, path: string): string {
  try {
    return deps.readFile(path);
  } catch {
    throw new SecretsServerFailure(
      `The mapping file ${path} named by SECRETS_API_MAPPING_FILE cannot be read. Mount the file at that path, then restart the server.`,
    );
  }
}

function openApiDocumentOf(deps: SecretsServerDeps): Record<string, unknown> {
  const path = deps.openApiPath;
  let text: string;
  try {
    text = deps.readFile(path);
  } catch {
    throw new SecretsServerFailure(
      `The OpenAPI document ${path} cannot be read. A new image build is the fix: rebuild the image so that the document is in place, then restart the server.`,
    );
  }
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new SecretsServerFailure(
      `The OpenAPI document ${path} is not JSON. A new image build is the fix: rebuild the image with a valid document, then restart the server.`,
    );
  }
}

function mappingSetting(text: string, path: string): TokenMapping[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new SecretsServerFailure(
      `The mapping file ${path} named by SECRETS_API_MAPPING_FILE is not JSON. Rewrite it as a JSON array of rows, then restart the server.`,
    );
  }
  if (!Array.isArray(parsed)) {
    throw new Error(
      `The mapping file ${path} must hold a JSON array of rows. Rewrite it as an array, then restart the server.`,
    );
  }
  return parsed.map((row: unknown, index) => mappingRow(row, index + 1));
}

export function signingKeysFor(
  url: string,
  deps: SecretsServerDeps,
): (keyId?: string) => Promise<SigningKey[]> {
  let cached: { keys: SigningKey[]; loadedAt: number } | undefined;
  return async (keyId) => {
    const now = deps.now();
    if (cached !== undefined && !needsRead(cached, keyId, now)) {
      return cached.keys;
    }
    let response: Response;
    try {
      response = await deps.fetch(url);
    } catch {
      throw new SecretsServerFailure(
        `The key set at ${url} cannot be reached. Check SECRETS_API_KEYCLOAK_JWKS_URL and that Keycloak answers, then retry.`,
      );
    }
    if (!response.ok) {
      throw new SecretsServerFailure(
        `The key set at ${url} answered ${response.status}. Check SECRETS_API_KEYCLOAK_JWKS_URL, then restart the server.`,
      );
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new SecretsServerFailure(
        `The key set at ${url} is not JSON. Check that the chart value \`keycloak.jwksUrl\` names the realm's certs endpoint, then retry.`,
      );
    }
    const keys =
      typeof body === "object" && body !== null && "keys" in body
        ? body.keys
        : undefined;
    if (!Array.isArray(keys)) {
      throw new SecretsServerFailure(
        `The key set at ${url} holds no key list. Check that the chart value \`keycloak.jwksUrl\` names the realm's certs endpoint, then retry.`,
      );
    }
    cached = { keys: keys as SigningKey[], loadedAt: now };
    return cached.keys;
  };
}

export function secretsServerSettings(
  variables: Variables,
  deps: SecretsServerDeps,
): SecretsServerSettings {
  const jwksUrl = requiredSetting(
    variables,
    "SECRETS_API_KEYCLOAK_JWKS_URL",
    "keycloak.jwksUrl",
  );
  const mappingPath = requiredSetting(
    variables,
    "SECRETS_API_MAPPING_FILE",
    "mapping",
  );
  const mapping = mappingSetting(mappingText(deps, mappingPath), mappingPath);
  const tokenFile =
    variables.SECRETS_API_SERVICE_ACCOUNT_TOKEN_FILE ?? defaultServiceTokenFile;
  const verifier = keycloakTokenVerifier({
    issuer: requiredSetting(
      variables,
      "SECRETS_API_KEYCLOAK_ISSUER",
      "keycloak.issuer",
    ),
    audience: requiredSetting(
      variables,
      "SECRETS_API_KEYCLOAK_AUDIENCE",
      "keycloak.audience",
    ),
    keys: signingKeysFor(jwksUrl, deps),
    now: () => Math.floor(deps.now() / 1000),
    mapping,
    log: deps.log,
  });
  return {
    port: portSetting(variables),
    options: {
      verifier,
      openBaoAddress: requiredSetting(
        variables,
        "SECRETS_API_OPENBAO_ADDRESS",
        "openBao.address",
      ),
      readServiceAccountToken: async () => deps.readFile(tokenFile).trim(),
      openApiDocument: openApiDocumentOf(deps),
      flagOn: flagSetting(variables),
      firstValue: noFirstValueFacts,
      restorableBackup: refusesEveryRestorableBackup,
      log: deps.log,
      maxBodyBytes,
    },
  };
}
