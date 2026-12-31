import { expect, test, vi } from "vitest";
import {
  secretsServerSettings,
  type SecretsServerDeps,
} from "./secrets-server-config.js";

const mappingPath = "/etc/secrets-api/mapping.json";
const openApiPath = "/app/dist/secrets-api.openapi.json";
const variables: Record<string, string | undefined> = {
  SECRETS_API_OPENBAO_ADDRESS: "https://openbao.kore-system.svc:8200",
  SECRETS_API_KEYCLOAK_ISSUER: "https://keycloak.example/realms/platform",
  SECRETS_API_KEYCLOAK_AUDIENCE: "secrets-api",
  SECRETS_API_KEYCLOAK_JWKS_URL:
    "https://keycloak.example/realms/platform/protocol/openid-connect/certs",
  SECRETS_API_MAPPING_FILE: mappingPath,
};
const files: Record<string, string> = {
  [mappingPath]: JSON.stringify([
    { group: "acme-writers", suborg: "acme", roles: ["read", "write"] },
  ]),
  [openApiPath]: JSON.stringify({ openapi: "3.1.0" }),
};

function deps(): SecretsServerDeps {
  return {
    readFile: vi.fn((path: string) => {
      const text = files[path];
      if (text === undefined) {
        throw new Error(`ENOENT: no such file ${path}`);
      }
      return text;
    }),
    fetch: vi.fn(async () => new Response(JSON.stringify({ keys: [] }))),
    now: () => 0,
    log: vi.fn(),
    openApiPath,
  };
}

test("refuses to start with the flag on and an empty environment, and names the chart value environment and SECRETS_API_ENVIRONMENT", () => {
  expect(() =>
    secretsServerSettings(
      { ...variables, SECRETS_API_FLAG: "on", SECRETS_API_ENVIRONMENT: "" },
      deps(),
    ),
  ).toThrow(
    /SECRETS_API_FLAG is on, but no environment is named\. Set the chart value `environment`, which sets `SECRETS_API_ENVIRONMENT`/,
  );
});

test("starts with the flag off and an empty environment", () => {
  const settings = secretsServerSettings(
    { ...variables, SECRETS_API_FLAG: "off", SECRETS_API_ENVIRONMENT: "" },
    deps(),
  );
  expect(settings.options.flagOn()).toBe(false);
});
