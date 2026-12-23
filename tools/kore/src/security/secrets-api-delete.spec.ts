import { expect, test, vi } from "vitest";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";

const word = (...parts: string[]) => parts.join("-");
const value = word("sample", "payload", "5b8e");
const writerToken = word("token", "acme", "writer");
const readerToken = word("token", "acme", "reader");
const otherToken = word("token", "globex", "writer");
const callers: Record<string, Caller> = {
  [writerToken]: { suborg: "acme", roles: ["write"] },
  [readerToken]: { suborg: "acme", roles: ["read"] },
  [otherToken]: { suborg: "globex", roles: ["write"] },
};
const path = "/v1/suborgs/acme/secrets/billing/api-key";
const bearer = (token?: string) =>
  token === undefined ? undefined : `Bearer ${token}`;
const remove = (token?: string, requestPath = path): SecretsRequest => ({
  method: "DELETE",
  path: requestPath,
  authorization: bearer(token),
});

const allFacts = {
  restoreDrillPassed: true,
  snapshotJobRan: true,
  offBoxCopiesConfirmed: true,
};

function dependencies(
  options: { deleteFails?: boolean; facts?: Record<string, boolean> } = {},
) {
  const write = vi.fn(async () => ({ version: 1 }));
  const listed = vi.fn(async () => []);
  const deleted = vi.fn(async () => {
    if (options.deleteFails) {
      throw new Error(`could not delete ${value}`);
    }
  });
  const log = vi.fn();
  const verifier = { verify: async (token: string) => callers[token] };
  return {
    deps: {
      verifier,
      store: { write, list: listed, delete: deleted },
      log,
      flagOn: () => true,
      firstValue: { read: async () => options.facts ?? allFacts },
    },
    deleted,
    write,
    log,
  };
}

test("deletes the secret for a token with the write role, and answers its name, never a value", async () => {
  const { deps, deleted } = dependencies();
  const response = await handleSecretsRequest(remove(writerToken), deps);
  expect(response.status).toBe(200);
  expect(deleted).toHaveBeenCalledWith("acme/billing/api-key");
  expect(response.body).toEqual({
    suborg: "acme",
    service: "billing",
    name: "api-key",
    deleted: true,
  });
  expect(JSON.stringify(response.body)).not.toContain(value);
});

test("refuses a delete with a token that holds only the read role, and the store is never touched", async () => {
  const { deps, deleted } = dependencies();
  const response = await handleSecretsRequest(remove(readerToken), deps);
  expect(response.status).toBe(403);
  expect(JSON.stringify(response.body)).toContain("write role");
  expect(deleted).not.toHaveBeenCalled();
});

test("refuses a delete with no token, and a token of another suborg", async () => {
  const { deps, deleted } = dependencies();
  const none = await handleSecretsRequest(remove(), deps);
  expect(none.status).toBe(401);
  const other = await handleSecretsRequest(remove(otherToken), deps);
  expect(other.status).toBe(403);
  expect(deleted).not.toHaveBeenCalled();
});

test("refuses a delete of a name that is not lower-case, and the store is never touched", async () => {
  const { deps, deleted } = dependencies();
  const response = await handleSecretsRequest(
    remove(writerToken, "/v1/suborgs/acme/secrets/billing/API_KEY"),
    deps,
  );
  expect(response.status).toBe(400);
  expect(deleted).not.toHaveBeenCalled();
});

test("deletes while the first-value facts are missing, so a removal is never blocked by the gate", async () => {
  const { deps, deleted } = dependencies({
    facts: { restoreDrillPassed: false },
  });
  const response = await handleSecretsRequest(remove(writerToken), deps);
  expect(response.status).toBe(200);
  expect(deleted).toHaveBeenCalledTimes(1);
});

test("answers 502 when the store fails to delete, and the response and the log hold no value", async () => {
  const { deps, log } = dependencies({ deleteFails: true });
  const response = await handleSecretsRequest(remove(writerToken), deps);
  expect(response.status).toBe(502);
  expect(JSON.stringify(response.body)).not.toContain(value);
  for (const call of log.mock.calls) {
    expect(String(call[0])).not.toContain(value);
  }
});

test("answers 404 while the secrets-api flag is off, and deletes nothing", async () => {
  const { deps, deleted } = dependencies();
  const response = await handleSecretsRequest(remove(writerToken), {
    ...deps,
    flagOn: () => false,
  });
  expect(response.status).toBe(404);
  expect(deleted).not.toHaveBeenCalled();
});
