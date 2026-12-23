import { expect, test, vi } from "vitest";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";
import { SecretStoreRefusal } from "./secrets-store-refusal.js";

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
  options: { deleteThrows?: Error; facts?: Record<string, boolean> } = {},
) {
  const write = vi.fn(async () => ({ version: 1 }));
  const listed = vi.fn(async () => []);
  const deleted = vi.fn(async () => {
    if (options.deleteThrows !== undefined) {
      throw options.deleteThrows;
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

test("refuses a delete while a first-value fact is missing, and the store is never touched", async () => {
  const { deps, deleted } = dependencies({
    facts: { restoreDrillPassed: false },
  });
  const response = await handleSecretsRequest(remove(writerToken), deps);
  expect(response.status).toBe(409);
  expect(JSON.stringify(response.body)).toContain("`restoreDrillPassed`");
  expect(JSON.stringify(response.body)).toContain("Nothing was deleted.");
  expect(deleted).not.toHaveBeenCalled();
});

test("answers 502 with the store's own refusal, which holds no value", async () => {
  const { deps, log } = dependencies({
    deleteThrows: new SecretStoreRefusal(
      "OpenBao refused the delete of acme/billing/api-key with status 403. Check that the token holds the capability for acme/billing/api-key, then try again.",
    ),
  });
  const response = await handleSecretsRequest(remove(writerToken), deps);
  expect(response.status).toBe(502);
  expect(JSON.stringify(response.body)).toContain("status 403");
  expect(JSON.stringify(response.body)).not.toContain(value);
  for (const call of log.mock.calls) {
    expect(String(call[0])).not.toContain(value);
  }
});

test("passes on a store failure that is not a refusal, so no store refusal is invented for it", async () => {
  const { deps } = dependencies({
    deleteThrows: new Error(`could not delete ${value}`),
  });
  await expect(handleSecretsRequest(remove(writerToken), deps)).rejects.toThrow(
    "could not delete",
  );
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
