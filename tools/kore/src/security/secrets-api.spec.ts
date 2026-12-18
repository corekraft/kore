import { expect, test, vi } from "vitest";
import {
  assertNoValueInLogLine,
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";

const value = "value-under-test-7f3a";
const tokens: Record<string, Caller> = {
  "token-acme-writer": { suborg: "acme", roles: ["write"] },
  "token-acme-reader": { suborg: "acme", roles: ["read"] },
  "token-globex-writer": { suborg: "globex", roles: ["write", "read"] },
};
const putPath = "/v1/suborgs/acme/secrets/billing/api-key";
const listPath = "/v1/suborgs/acme/secrets";
const bearer = (token?: string) =>
  token === undefined ? undefined : `Bearer ${token}`;
const put = (
  token?: string,
  body = JSON.stringify({ value }),
): SecretsRequest => ({
  method: "PUT",
  path: putPath,
  authorization: bearer(token),
  body,
});
const list = (token?: string): SecretsRequest => ({
  method: "GET",
  path: listPath,
  authorization: bearer(token),
});

function dependencies() {
  const write = vi.fn(async () => ({ version: 3 }));
  const listed = vi.fn(async () => [
    { name: "billing/api-key", versions: [1, 2, 3] },
  ]);
  const log = vi.fn();
  const verifier = { verify: async (token: string) => tokens[token] };
  return {
    deps: { verifier, store: { write, list: listed }, log },
    write,
    listed,
    log,
  };
}

test("refuses a request with no token, and the store is never written", async () => {
  const { deps, write } = dependencies();
  const response = await handleSecretsRequest(put(), deps);
  expect(response.status).toBe(401);
  expect(JSON.stringify(response.body)).toContain("Authorization");
  expect(write).not.toHaveBeenCalled();
});

test("refuses a token of another suborg, and the store is never written", async () => {
  const { deps, write } = dependencies();
  const response = await handleSecretsRequest(put("token-globex-writer"), deps);
  expect(response.status).toBe(403);
  expect(JSON.stringify(response.body)).toContain("suborg `globex`");
  expect(write).not.toHaveBeenCalled();
});

test("refuses an unknown token, and the store is never written", async () => {
  const { deps, write } = dependencies();
  const response = await handleSecretsRequest(put("token-nobody"), deps);
  expect(response.status).toBe(401);
  expect(write).not.toHaveBeenCalled();
});

test("refuses a write with a token that holds only the read role", async () => {
  const { deps, write } = dependencies();
  const response = await handleSecretsRequest(put("token-acme-reader"), deps);
  expect(response.status).toBe(403);
  expect(JSON.stringify(response.body)).toContain("write role");
  expect(write).not.toHaveBeenCalled();
});

test("writes the value under the caller's own suborg and answers the version, never the value", async () => {
  const { deps, write } = dependencies();
  const response = await handleSecretsRequest(put("token-acme-writer"), deps);
  expect(response.status).toBe(200);
  expect(write).toHaveBeenCalledWith("acme/billing/api-key", value);
  expect(response.body).toEqual({
    suborg: "acme",
    service: "billing",
    name: "api-key",
    version: 3,
  });
});

test("lists the names and versions of the caller's suborg, with no value field", async () => {
  const { deps, listed } = dependencies();
  const response = await handleSecretsRequest(list("token-acme-reader"), deps);
  expect(response.status).toBe(200);
  expect(listed).toHaveBeenCalledWith("acme");
  expect(response.body).toEqual({
    secrets: [{ name: "billing/api-key", versions: [1, 2, 3] }],
  });
});

test("refuses a list of another suborg with a token of acme", async () => {
  const { deps, listed } = dependencies();
  const request: SecretsRequest = {
    method: "GET",
    path: "/v1/suborgs/globex/secrets",
    authorization: "Bearer token-acme-reader",
  };
  const response = await handleSecretsRequest(request, deps);
  expect(response.status).toBe(403);
  expect(listed).not.toHaveBeenCalled();
});

test("refuses a body with no value, and the error names the field", async () => {
  const { deps, write } = dependencies();
  const body = JSON.stringify({ note: "no value here" });
  const response = await handleSecretsRequest(
    put("token-acme-writer", body),
    deps,
  );
  expect(response.status).toBe(400);
  expect(JSON.stringify(response.body)).toContain("`value`");
  expect(write).not.toHaveBeenCalled();
});

test("refuses a service or name that is not lower-case letters, digits and hyphens", async () => {
  const { deps, write } = dependencies();
  const request: SecretsRequest = {
    method: "PUT",
    path: "/v1/suborgs/acme/secrets/billing/API_KEY",
    authorization: "Bearer token-acme-writer",
    body: JSON.stringify({ value }),
  };
  const response = await handleSecretsRequest(request, deps);
  expect(response.status).toBe(400);
  expect(write).not.toHaveBeenCalled();
});

test("the response and the logs never hold the value, on success, on refusal and on a store failure", async () => {
  const { deps, log } = dependencies();
  const failing = {
    ...deps,
    log: vi.fn(),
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
  const lines = [...log.mock.calls, ...failing.log.mock.calls].flat();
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
