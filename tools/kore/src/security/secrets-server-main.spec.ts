import { describe, expect, test, vi } from "vitest";
import { runEntryPoint, type EntryDeps } from "./secrets-server-main.js";
import { serviceToken } from "./secrets-server-support.js";

const mappingPath = "/etc/secrets-api/mapping.json";
const openApiPath = "/app/dist/secrets-api.openapi.json";

const readable: Record<string, string> = {
  [mappingPath]: JSON.stringify([
    { group: "acme-writers", suborg: "acme", roles: ["read", "write"] },
  ]),
  "/var/run/secrets/openbao/token": serviceToken,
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

function entryDeps(overrides: Partial<EntryDeps> = {}): EntryDeps {
  return {
    readFile: vi.fn((path: string) => {
      const text = readable[path];
      if (text === undefined) {
        throw new Error(`ENOENT: no such file ${path}`);
      }
      return text;
    }),
    fetch: vi.fn(async () => new Response(JSON.stringify({ keys: [] }))),
    now: () => 0,
    log: vi.fn(),
    openApiPath,
    serve: vi.fn(),
    ...overrides,
  };
}

describe("runEntryPoint", () => {
  test("listens on the configured port, and logs the state of the flag without any value", () => {
    const deps = entryDeps();
    const code = runEntryPoint(variables, deps);
    expect(code).toBe(0);
    expect(deps.serve).toHaveBeenCalledWith(8080, expect.any(Function));
    const lines = vi.mocked(deps.log).mock.calls.map(([line]) => String(line));
    expect(lines.join("\n")).toContain("port 8080");
    expect(lines.join("\n")).toContain("flag secrets-api is off");
    expect(lines.join("\n")).not.toContain(serviceToken);
  });

  test("names the setting it lacks, and starts no listener", () => {
    const deps = entryDeps();
    const code = runEntryPoint(
      { ...variables, SECRETS_API_MAPPING_FILE: undefined },
      deps,
    );
    expect(code).toBe(1);
    expect(deps.serve).not.toHaveBeenCalled();
    expect(
      vi.mocked(deps.log).mock.calls.map(([line]) => String(line)),
    ).toEqual([expect.stringContaining("Set `SECRETS_API_MAPPING_FILE`")]);
  });
});
