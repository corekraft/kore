import { expect, test, vi } from "vitest";
import {
  assertNoValueInLogLine,
  handleSecretsRequest,
  type Caller,
  type SecretsDependencies,
  type SecretsRequest,
  type SecretStore,
  type TokenVerifier,
} from "./secrets-api.js";

const value = "value-under-test-7f3a";
const acmeWriter: Caller = { suborg: "acme", roles: ["write"] };
const acmeReader: Caller = { suborg: "acme", roles: ["read"] };
const globexWriter: Caller = { suborg: "globex", roles: ["write", "read"] };
const tokens: Record<string, Caller> = {
  "token-acme-writer": acmeWriter,
  "token-acme-reader": acmeReader,
  "token-globex-writer": globexWriter,
};
const putPath = "/v1/suborgs/acme/secrets/billing/api-key";
const listPath = "/v1/suborgs/acme/secrets";

function dependencies(): SecretsDependencies & {
  store: { write: ReturnType<typeof vi.fn>; list: ReturnType<typeof vi.fn> };
  log: ReturnType<typeof vi.fn>;
} {
  const verifier: TokenVerifier = {
    verify: vi.fn(async (token: string) => tokens[token]),
  };
  const store: SecretStore = {
    write: vi.fn(async () => ({ version: 3 })),
    list: vi.fn(async () => [{ name: "billing/api-key", versions: [1, 2, 3] }]),
  };
  return { verifier, store, log: vi.fn() } as ReturnType<typeof dependencies>;
}

function put(
  token?: string,
  body: string = JSON.stringify({ value }),
): SecretsRequest {
  return {
    method: "PUT",
    path: putPath,
    authorization: token === undefined ? undefined : `Bearer ${token}`,
    body,
  };
}

function list(token?: string): SecretsRequest {
  return {
    method: "GET",
    path: listPath,
    authorization: token === undefined ? undefined : `Bearer ${token}`,
  };
}

test("refuses a request with no token, and the store is never written", async () => {
  const deps = dependencies();
  const response = await handleSecretsRequest(put(), deps);
  expect(response.status).toBe(401);
  expect(JSON.stringify(response.body)).toContain("Authorization");
  expect(deps.store.write).not.toHaveBeenCalled();
});

test("refuses a token of another suborg, and the store is never written", async () => {
  const deps = dependencies();
  const response = await handleSecretsRequest(put("token-globex-writer"), deps);
  expect(response.status).toBe(403);
  expect(JSON.stringify(response.body)).toContain("suborg `globex`");
  expect(deps.store.write).not.toHaveBeenCalled();
});

test("refuses an unknown token, and the store is never written", async () => {
  const deps = dependencies();
  const response = await handleSecretsRequest(put("token-nobody"), deps);
  expect(response.status).toBe(401);
  expect(deps.store.write).not.toHaveBeenCalled();
});

test("refuses a write with a token that holds only the read role", async () => {
  const deps = dependencies();
  const response = await handleSecretsRequest(put("token-acme-reader"), deps);
  expect(response.status).toBe(403);
  expect(JSON.stringify(response.body)).toContain("write role");
  expect(deps.store.write).not.toHaveBeenCalled();
});

test("writes the value under the caller's own suborg and answers the version, never the value", async () => {
  const deps = dependencies();
  const response = await handleSecretsRequest(put("token-acme-writer"), deps);
  expect(response.status).toBe(200);
  expect(deps.store.write).toHaveBeenCalledWith("acme/billing/api-key", value);
  expect(response.body).toEqual({
    suborg: "acme",
    service: "billing",
    name: "api-key",
    version: 3,
  });
});

test("lists the names and versions of the caller's suborg, with no value field", async () => {
  const deps = dependencies();
  const response = await handleSecretsRequest(list("token-acme-reader"), deps);
  expect(response.status).toBe(200);
  expect(deps.store.list).toHaveBeenCalledWith("acme");
  expect(response.body).toEqual({
    secrets: [{ name: "billing/api-key", versions: [1, 2, 3] }],
  });
});

test("refuses a list of another suborg with a token of acme", async () => {
  const deps = dependencies();
  const request: SecretsRequest = {
    method: "GET",
    path: "/v1/suborgs/globex/secrets",
    authorization: "Bearer token-acme-reader",
  };
  const response = await handleSecretsRequest(request, deps);
  expect(response.status).toBe(403);
  expect(deps.store.list).not.toHaveBeenCalled();
});

test("refuses a body with no value, and the error names the field", async () => {
  const deps = dependencies();
  const response = await handleSecretsRequest(
    put("token-acme-writer", JSON.stringify({ note: "no value here" })),
    deps,
  );
  expect(response.status).toBe(400);
  expect(JSON.stringify(response.body)).toContain("`value`");
  expect(deps.store.write).not.toHaveBeenCalled();
});

test("refuses a service or name that is not lower-case letters, digits and hyphens", async () => {
  const deps = dependencies();
  const request: SecretsRequest = {
    method: "PUT",
    path: "/v1/suborgs/acme/secrets/billing/API_KEY",
    authorization: "Bearer token-acme-writer",
    body: JSON.stringify({ value }),
  };
  const response = await handleSecretsRequest(request, deps);
  expect(response.status).toBe(400);
  expect(deps.store.write).not.toHaveBeenCalled();
});

test("the response and the logs never hold the value, on success, on refusal and on a store failure", async () => {
  const deps = dependencies();
  const failing = {
    ...deps,
    store: {
      ...deps.store,
      write: vi.fn(async () => {
        throw new Error(`could not write ${value}`);
      }),
    },
  };
  const responses = [
    await handleSecretsRequest(put("token-acme-writer"), deps),
    await handleSecretsRequest(put("token-globex-writer"), deps),
    await handleSecretsRequest(put("token-acme-writer"), failing),
  ];
  for (const response of responses) {
    expect(JSON.stringify(response.body)).not.toContain(value);
  }
  expect(responses[2]!.status).toBe(502);
  const lines = [...deps.log.mock.calls, ...failing.log.mock.calls].flat();
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) {
    expect(String(line)).not.toContain(value);
  }
});

test("a log line that holds the value fails the check, and a line without it passes", () => {
  expect(() =>
    assertNoValueInLogLine(`wrote the body ${value} to the store`, value),
  ).toThrow(/log line holds a secret value/);
  expect(() =>
    assertNoValueInLogLine(
      "PUT /v1/suborgs/acme/secrets/billing/api-key 200",
      value,
    ),
  ).not.toThrow();
});
