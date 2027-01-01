import { describe, expect, test, vi } from "vitest";
import {
  secretsServerSettings,
  type SecretsServerDeps,
} from "./secrets-server-config.js";
import { serviceToken } from "./secrets-server-support.js";

const mappingPath = "/etc/secrets-api/mapping.json";
const openApiPath = "/app/dist/secrets-api.openapi.json";
const serviceTokenPath = "/var/run/secrets/openbao/token";

const files: Record<string, string> = {
  [mappingPath]: JSON.stringify([
    { group: "acme-writers", suborg: "acme", roles: ["read", "write"] },
  ]),
  [serviceTokenPath]: `${serviceToken}\n`,
  [openApiPath]: JSON.stringify({ openapi: "3.1.0" }),
};

const variables: Record<string, string | undefined> = {
  SECRETS_API_OPENBAO_ADDRESS: "https://openbao.kore-system.svc:8200",
  SECRETS_API_KEYCLOAK_ISSUER: "https://keycloak.example/realms/platform",
  SECRETS_API_KEYCLOAK_AUDIENCE: "secrets-api",
  SECRETS_API_KEYCLOAK_JWKS_URL:
    "https://keycloak.example/realms/platform/protocol/openid-connect/certs",
  SECRETS_API_MAPPING_FILE: mappingPath,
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

describe("secretsServerSettings made-up values", () => {
  test("leaves the made-up setting off when no variable names it", () => {
    const settings = secretsServerSettings(variables, deps());
    expect(settings.options.madeUpValues?.()).toBe(false);
  });

  test("turns the made-up setting on in nonprod, which names its environment", () => {
    const settings = secretsServerSettings(
      {
        ...variables,
        SECRETS_API_MADE_UP_VALUES: "on",
        SECRETS_API_ENVIRONMENT: "nonprod",
      },
      deps(),
    );
    expect(settings.options.madeUpValues?.()).toBe(true);
  });

  test("refuses the made-up setting on in prod, names the environment, and names the chart value that turns it off", () => {
    expect(() =>
      secretsServerSettings(
        {
          ...variables,
          SECRETS_API_MADE_UP_VALUES: "on",
          SECRETS_API_ENVIRONMENT: "prod",
        },
        deps(),
      ),
    ).toThrow(
      /`prod`.*Set the chart value `madeUpValues`, which sets `SECRETS_API_MADE_UP_VALUES`, to `off`, then restart the server/,
    );
  });

  test("starts in prod with the made-up setting off, because the setting is what a prod server must not turn on", () => {
    const settings = secretsServerSettings(
      {
        ...variables,
        SECRETS_API_MADE_UP_VALUES: "off",
        SECRETS_API_ENVIRONMENT: "prod",
      },
      deps(),
    );
    expect(settings.options.madeUpValues?.()).toBe(false);
  });

  test("refuses the made-up setting on when no environment is named, and names the chart value that sets the environment", () => {
    expect(() =>
      secretsServerSettings(
        { ...variables, SECRETS_API_MADE_UP_VALUES: "on" },
        deps(),
      ),
    ).toThrow(
      /Set the chart value `environment`, which sets `SECRETS_API_ENVIRONMENT`, to the environment name/,
    );
  });

  test("refuses a made-up setting that is neither on nor off, and names the chart value that sets it", () => {
    expect(() =>
      secretsServerSettings(
        {
          ...variables,
          SECRETS_API_MADE_UP_VALUES: "yes",
          SECRETS_API_ENVIRONMENT: "nonprod",
        },
        deps(),
      ),
    ).toThrow(
      /SECRETS_API_MADE_UP_VALUES must be `on` or `off`.*Set the chart value `madeUpValues`, which sets it, to on or off/,
    );
  });
});
