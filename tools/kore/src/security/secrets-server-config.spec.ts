import { describe, expect, test, vi } from "vitest";
import {
  secretsServerSettings,
  signingKeysFor,
  type SecretsServerDeps,
} from "./secrets-server-config.js";
import { SecretsServerFailure } from "./secrets-server-failure.js";
import { serviceToken } from "./secrets-server-support.js";

const mappingPath = "/etc/secrets-api/mapping.json";
const openApiPath = "/app/dist/secrets-api.openapi.json";
const jwksUrl =
  "https://keycloak.example/realms/platform/protocol/openid-connect/certs";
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
  SECRETS_API_KEYCLOAK_JWKS_URL: jwksUrl,
  SECRETS_API_MAPPING_FILE: mappingPath,
};

function depsWith(
  overrides: Partial<SecretsServerDeps> = {},
  readable: Record<string, string> = files,
): SecretsServerDeps {
  return {
    readFile: vi.fn((path: string) => {
      const text = readable[path];
      if (text === undefined) {
        throw new Error(`ENOENT: no such file ${path}`);
      }
      return text;
    }),
    fetch: vi.fn(
      async () => new Response(JSON.stringify({ keys: [{ kty: "RSA" }] })),
    ),
    now: () => 0,
    log: vi.fn(),
    openApiPath,
    ...overrides,
  };
}

describe("secretsServerSettings", () => {
  test("reads each setting from its variable, and takes the port and the token file at their defaults", async () => {
    const deps = depsWith();
    const settings = secretsServerSettings(variables, deps);
    expect(settings.port).toBe(8080);
    expect(settings.options.openBaoAddress).toBe(
      "https://openbao.kore-system.svc:8200",
    );
    expect(await settings.options.readServiceAccountToken()).toBe(serviceToken);
    expect(deps.readFile).toHaveBeenCalledWith(serviceTokenPath);
    expect(settings.options.maxBodyBytes).toBe(65536);
  });

  test("names the missing variable and the chart value that sets it", () => {
    expect(() =>
      secretsServerSettings(
        { ...variables, SECRETS_API_KEYCLOAK_ISSUER: undefined },
        depsWith(),
      ),
    ).toThrow(
      /`SECRETS_API_KEYCLOAK_ISSUER` is not set. Set the chart value `keycloak\.issuer`/,
    );
  });

  test.each([
    ["SECRETS_API_OPENBAO_ADDRESS", "openBao.address"],
    ["SECRETS_API_KEYCLOAK_AUDIENCE", "keycloak.audience"],
    ["SECRETS_API_KEYCLOAK_JWKS_URL", "keycloak.jwksUrl"],
    ["SECRETS_API_MAPPING_FILE", "mapping"],
  ])(
    "names the chart value that sets %s when the variable is missing",
    (name, chartValue) => {
      expect(() =>
        secretsServerSettings({ ...variables, [name]: undefined }, depsWith()),
      ).toThrow(`Set the chart value \`${chartValue}\``);
    },
  );

  test("names the flag's chart value when the flag holds neither on nor off", () => {
    expect(() =>
      secretsServerSettings(
        { ...variables, SECRETS_API_FLAG: "maybe" },
        depsWith(),
      ),
    ).toThrow("Set the chart value `flag`");
  });

  test("reads no first-value record yet, so the gate refuses every write", async () => {
    const settings = secretsServerSettings(variables, depsWith());
    const { facts } = await settings.options.firstValue.read("kore-nonprod");
    expect(Object.values(facts)).not.toContain(true);
  });

  test("names no restorable backup yet, so the server refuses every delete and names the issue that builds the secrets API", async () => {
    const settings = secretsServerSettings(variables, depsWith());
    const answer = await settings.options.restorableBackup.holdsVersion(
      "acme/billing/api-key",
      3,
    );
    expect(answer.holds).toBe(false);
    expect(answer.reason).toContain(
      "[Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369)",
    );
  });
});

describe("secretsServerSettings flags and port", () => {
  test.each(["0", "65536", "eighty"])(
    "refuses the port %s, which is not a whole number from 1 to 65535",
    (port) => {
      expect(() =>
        secretsServerSettings(
          { ...variables, SECRETS_API_PORT: port },
          depsWith(),
        ),
      ).toThrow(/SECRETS_API_PORT must be a whole number from 1 to 65535/);
    },
  );

  test("keeps the flag secrets-api off when its variable is unset", () => {
    const settings = secretsServerSettings(variables, depsWith());
    expect(settings.options.flagOn()).toBe(false);
  });

  test("turns the flag on only for the value on", () => {
    const on = { ...variables, SECRETS_API_FLAG: "on" };
    const settings = secretsServerSettings(
      { ...on, SECRETS_API_ENVIRONMENT: "nonprod" },
      depsWith(),
    );
    expect(settings.options.flagOn()).toBe(true);
  });

  test("refuses a flag value that is neither on nor off, so a typo cannot turn the API on", () => {
    expect(() =>
      secretsServerSettings(
        { ...variables, SECRETS_API_FLAG: "yes" },
        depsWith(),
      ),
    ).toThrow(/SECRETS_API_FLAG must be `on` or `off`/);
  });
});

describe("secretsServerSettings mapping file", () => {
  test("refuses a mapping row that names no suborg, and names the row", () => {
    const readable = {
      ...files,
      [mappingPath]: JSON.stringify([
        { group: "acme-writers", roles: ["read"] },
      ]),
    };
    expect(() =>
      secretsServerSettings(variables, depsWith({}, readable)),
    ).toThrow(/row 1 of the mapping file names no suborg/);
  });

  test("refuses a mapping row whose role is neither read nor write", () => {
    const readable = {
      ...files,
      [mappingPath]: JSON.stringify([
        { group: "acme-writers", suborg: "acme", roles: ["admin"] },
      ]),
    };
    expect(() =>
      secretsServerSettings(variables, depsWith({}, readable)),
    ).toThrow(/roles of row 1 must be read or write/);
  });

  test("refuses a mapping row that names neither a group nor a client", () => {
    const readable = {
      ...files,
      [mappingPath]: JSON.stringify([{ suborg: "acme", roles: ["read"] }]),
    };
    expect(() =>
      secretsServerSettings(variables, depsWith({}, readable)),
    ).toThrow(/row 1 must name exactly one of `group` or `client`/);
  });

  test("refuses a mapping file that is not JSON, as a server failure that names the file, the setting and the fix", () => {
    const readable = { ...files, [mappingPath]: "rows: [not json" };
    const failure = () =>
      secretsServerSettings(variables, depsWith({}, readable));
    expect(failure).toThrow(SecretsServerFailure);
    expect(failure).toThrow(/\/etc\/secrets-api\/mapping.json/);
    expect(failure).toThrow(/SECRETS_API_MAPPING_FILE/);
    expect(failure).toThrow(/Rewrite it as a JSON array/);
  });

  test("refuses a mapping file the server cannot read, as a server failure that names the file, the setting and the fix", () => {
    const readable = { ...files };
    delete readable[mappingPath];
    const failure = () =>
      secretsServerSettings(variables, depsWith({}, readable));
    expect(failure).toThrow(SecretsServerFailure);
    expect(failure).toThrow(/\/etc\/secrets-api\/mapping.json/);
    expect(failure).toThrow(/SECRETS_API_MAPPING_FILE/);
    expect(failure).toThrow(/Mount the file/);
  });

  test("refuses a mapping file that is not a JSON array, and names the file", () => {
    const readable = { ...files, [mappingPath]: JSON.stringify({}) };
    expect(() =>
      secretsServerSettings(variables, depsWith({}, readable)),
    ).toThrow(
      /The mapping file \/etc\/secrets-api\/mapping.json must hold a JSON array/,
    );
  });
});

describe("secretsServerSettings OpenAPI document", () => {
  test("refuses an OpenAPI document the server cannot read, as a server failure that names the file and the fix", () => {
    const readable = { ...files };
    delete readable[openApiPath];
    const failure = () =>
      secretsServerSettings(variables, depsWith({}, readable));
    expect(failure).toThrow(SecretsServerFailure);
    expect(failure).toThrow(/\/app\/dist\/secrets-api.openapi.json/);
    expect(failure).toThrow(/new image build/);
  });

  test("refuses an OpenAPI document that is not JSON, as a server failure that names the file and the fix", () => {
    const readable = { ...files, [openApiPath]: "openapi: 3.1.0" };
    const failure = () =>
      secretsServerSettings(variables, depsWith({}, readable));
    expect(failure).toThrow(SecretsServerFailure);
    expect(failure).toThrow(/\/app\/dist\/secrets-api.openapi.json/);
    expect(failure).toThrow(/new image build/);
  });
});

describe("signingKeysFor", () => {
  test("fetches the signing keys once, and fetches them again after five minutes", async () => {
    let clock = 0;
    const deps = depsWith({ now: () => clock });
    const keys = signingKeysFor(jwksUrl, deps);
    await keys();
    await keys();
    expect(deps.fetch).toHaveBeenCalledTimes(1);
    clock = 5 * 60 * 1000;
    await keys();
    expect(deps.fetch).toHaveBeenCalledTimes(2);
  });

  test("refuses a JWKS answer that holds no key list, and names the URL to check", async () => {
    const deps = depsWith({
      fetch: vi.fn(async () => new Response(JSON.stringify({}))),
    });
    await expect(signingKeysFor(jwksUrl, deps)()).rejects.toThrow(
      /holds no key list.*chart value `keycloak\.jwksUrl`/,
    );
    await expect(signingKeysFor(jwksUrl, deps)()).rejects.toBeInstanceOf(
      SecretsServerFailure,
    );
  });

  test("refuses a JWKS answer that is not ok, as a server failure that names the status", async () => {
    const deps = depsWith({
      fetch: vi.fn(async () => new Response("unavailable", { status: 503 })),
    });
    const failure = signingKeysFor(jwksUrl, deps)();
    await expect(failure).rejects.toBeInstanceOf(SecretsServerFailure);
    await expect(failure).rejects.toThrow(/answered 503/);
  });

  test("refuses a JWKS URL that cannot be fetched, as a server failure that names the URL to check", async () => {
    const deps = depsWith({
      fetch: vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    });
    const failure = signingKeysFor(jwksUrl, deps)();
    await expect(failure).rejects.toBeInstanceOf(SecretsServerFailure);
    await expect(failure).rejects.toThrow(
      /cannot be reached.*chart value `keycloak\.jwksUrl`/,
    );
  });

  test("refuses a JWKS answer that is not JSON, as a server failure that holds no part of the answer", async () => {
    const deps = depsWith({
      fetch: vi.fn(
        async () => new Response("<html>answer-body-marker-5c7e</html>"),
      ),
    });
    const failure = signingKeysFor(jwksUrl, deps)();
    await expect(failure).rejects.toBeInstanceOf(SecretsServerFailure);
    await expect(failure).rejects.not.toThrow("answer-body-marker");
  });
});

describe("signingKeysFor, when a second read fails", () => {
  test("logs a failed second read once, with the address, and keeps serving the last good keys", async () => {
    const lastGoodReadAt = Date.parse("2026-12-28T09:00:00.000Z");
    let clock = lastGoodReadAt;
    const firstKeys = { keys: [{ kid: "kid-first", kty: "RSA" }] };
    const deps = depsWith({
      now: () => clock,
      fetch: vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify(firstKeys)))
        .mockResolvedValueOnce(new Response("unavailable", { status: 503 })),
    });
    const keys = signingKeysFor(jwksUrl, deps);
    await keys();
    clock = lastGoodReadAt + 31 * 1000;
    const served = await keys("kid-unknown-to-cache");
    expect(served).toEqual([{ kid: "kid-first", kty: "RSA" }]);
    expect(deps.log).toHaveBeenCalledTimes(1);
    const line = String(vi.mocked(deps.log).mock.calls[0]?.[0]);
    expect(line).toMatch(/The second read of the Keycloak keys failed\./);
    expect(line).toContain(jwksUrl);
    expect(line).toContain("The keys of 2026-12-28T09:00:00.000Z stay in use.");
    expect(line).not.toContain("kid-unknown-to-cache");
    expect(line).not.toContain(serviceToken);
  });
});
