import { expect, test, vi } from "vitest";
import {
  noFirstValueFacts,
  type FailedRead,
} from "./secrets-first-value-gate.js";
import { refusesEveryRestorableBackup } from "./secrets-restorable-backup.js";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";

const value = "value-under-test-7f3a";
const tokens: Record<string, Caller> = {
  "token-acme-writer": { suborg: "acme", roles: ["write"] },
  "token-acme-reader": { suborg: "acme", roles: ["read"] },
  "token-globex-writer": { suborg: "globex", roles: ["write", "read"] },
  "token-kore-billing-writer": { suborg: "kore-billing", roles: ["write"] },
  "token-kore-billing-reader": { suborg: "kore-billing", roles: ["read"] },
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

const allFacts = {
  restoreDrillPassed: true,
  snapshotJobRan: true,
  offBoxCopiesConfirmed: true,
};

function dependencies(
  options: {
    flagOn?: boolean;
    facts?: Record<string, boolean>;
    failedReads?: readonly FailedRead[];
  } = {},
) {
  const write = vi.fn(async () => ({ version: 3 }));
  const listed = vi.fn(async () => [
    { name: "billing/api-key", versions: [1, 2, 3] },
  ]);
  const log = vi.fn();
  const verifier = { verify: async (token: string) => tokens[token] };
  const firstValue = {
    read: async () => ({
      facts: options.facts ?? allFacts,
      failedReads: options.failedReads ?? [],
    }),
  };
  return {
    deps: {
      verifier,
      store: {
        write,
        list: listed,
        currentVersion: vi.fn(async () => 3),
        delete: vi.fn(async () => {}),
      },
      log,
      flagOn: () => options.flagOn ?? true,
      environment: "kore-nonprod",
      firstValue,
      restorableBackup: refusesEveryRestorableBackup,
    },
    write,
    listed,
    log,
  };
}

test("refuses a request with no token or an unknown token, and the store is never written", async () => {
  const { deps, write } = dependencies();
  const response = await handleSecretsRequest(put(), deps);
  expect(response.status).toBe(401);
  expect(JSON.stringify(response.body)).toContain("Authorization");
  const unknown = await handleSecretsRequest(put("token-nobody"), deps);
  expect(unknown.status).toBe(401);
  expect(write).not.toHaveBeenCalled();
});

test("refuses a token of another suborg, and the store is never written", async () => {
  const { deps, write } = dependencies();
  const response = await handleSecretsRequest(put("token-globex-writer"), deps);
  expect(response.status).toBe(403);
  expect(JSON.stringify(response.body)).toContain("suborg `globex`");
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
  const path = "/v1/suborgs/acme/secrets/billing/API_KEY";
  const response = await handleSecretsRequest(
    { ...put("token-acme-writer"), path },
    deps,
  );
  expect(response.status).toBe(400);
  expect(write).not.toHaveBeenCalled();
});

test("refuses a service that starts with kore- with status 400 and the reserved-name message, before the store is called", async () => {
  const { deps, write } = dependencies();
  const request: SecretsRequest = {
    ...put("token-acme-writer"),
    path: "/v1/suborgs/acme/secrets/kore-api-tokens/billing-sync",
  };
  const response = await handleSecretsRequest(request, deps);
  expect(response.status).toBe(400);
  expect(JSON.stringify(response.body)).toMatch(
    /starts with kore-, which the platform reserves for API tokens/,
  );
  expect(write).not.toHaveBeenCalled();
});

test("refuses a PUT to a suborg that starts with kore- with status 400 and the reserved-suborg message, and the store is never written", async () => {
  const { deps, write } = dependencies();
  const request: SecretsRequest = {
    method: "PUT",
    path: "/v1/suborgs/kore-billing/secrets/billing/api-key",
    authorization: "Bearer token-kore-billing-writer",
    body: JSON.stringify({ value }),
  };
  const response = await handleSecretsRequest(request, deps);
  expect(response.status).toBe(400);
  expect(JSON.stringify(response.body)).toMatch(
    /The suborg kore-billing starts with kore-, which the platform reserves/,
  );
  expect(write).not.toHaveBeenCalled();
});

test("refuses a list of a suborg that starts with kore- with status 400 and the reserved-suborg message, and the store is never listed", async () => {
  const { deps, listed } = dependencies();
  const request: SecretsRequest = {
    method: "GET",
    path: "/v1/suborgs/kore-billing/secrets",
    authorization: "Bearer token-kore-billing-reader",
  };
  const response = await handleSecretsRequest(request, deps);
  expect(response.status).toBe(400);
  expect(JSON.stringify(response.body)).toMatch(
    /The suborg kore-billing starts with kore-, which the platform reserves/,
  );
  expect(listed).not.toHaveBeenCalled();
});

test("answers no route while the secrets-api flag is off, names the flag, and never reaches the store", async () => {
  const { deps, write, listed } = dependencies({ flagOn: false });
  const written = await handleSecretsRequest(put("token-acme-writer"), deps);
  const listing = await handleSecretsRequest(list("token-acme-reader"), deps);
  expect(written.status).toBe(404);
  expect(listing.status).toBe(404);
  expect(JSON.stringify(written.body)).toContain("`secrets-api`");
  expect(JSON.stringify(written.body)).toContain("harness flag activate");
  expect(write).not.toHaveBeenCalled();
  expect(listed).not.toHaveBeenCalled();
});

test.each([
  ["restoreDrillPassed", "a restore drill of an OpenBao snapshot passed"],
  ["snapshotJobRan", "the OpenBao snapshot job ran"],
  ["offBoxCopiesConfirmed", "the owner confirmed the off-box copies"],
])(
  "refuses the first value while %s is missing, names that fact, and writes nothing",
  async (missingFact, description) => {
    const facts = { ...allFacts, [missingFact]: false };
    const { deps, write } = dependencies({ facts });
    const response = await handleSecretsRequest(put("token-acme-writer"), deps);
    expect(response.status).toBe(409);
    const text = JSON.stringify(response.body);
    expect(text).toContain(`\`${missingFact}\``);
    expect(text).toContain(description);
    expect(write).not.toHaveBeenCalled();
  },
);

test("accepts the first value once all three facts hold", async () => {
  const { deps, write } = dependencies({ facts: allFacts });
  const response = await handleSecretsRequest(put("token-acme-writer"), deps);
  expect(response.status).toBe(200);
  expect(write).toHaveBeenCalledWith("acme/billing/api-key", value);
});

const failedDrillRecordsText =
  'This API could not read the drill records, so it cannot tell whether these facts are recorded. Find the line "The read of the drill records failed" in the log of the secrets API, repair that source, then send the request again.';

const failedCurrentKeyText =
  'This API could not read the current key, so it cannot tell whether these facts are recorded. Find the line "The read of the current key failed" in the log of the secrets API, repair that source, then send the request again.';

const failedBothReadsText =
  'This API could not read the drill records and the current key, so it cannot tell whether these facts are recorded. Find the lines "The read of the drill records failed" and "The read of the current key failed" in the log of the secrets API, repair those sources, then send the request again.';

test.each([
  ["the drill records read fails", ["drill records"], failedDrillRecordsText],
  ["the current key read fails", ["current key"], failedCurrentKeyText],
  ["both reads fail", ["drill records", "current key"], failedBothReadsText],
] as const)(
  "refuses a write with 409 and the failed-read text when %s",
  async (_name, failedReads, expected) => {
    const { deps, write } = dependencies({ failedReads });
    const response = await handleSecretsRequest(put("token-acme-writer"), deps);
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: expected });
    expect(JSON.stringify(response.body)).not.toContain(
      "No source of these facts exists yet",
    );
    expect(write).not.toHaveBeenCalled();
  },
);

test("with the stub, which gives no fact, refuses the first value and names all three facts", async () => {
  const { deps, write } = dependencies();
  const response = await handleSecretsRequest(put("token-acme-writer"), {
    ...deps,
    firstValue: noFirstValueFacts,
  });
  expect(response.status).toBe(409);
  const text = JSON.stringify(response.body);
  expect(text).toContain("`restoreDrillPassed`");
  expect(text).toContain("`snapshotJobRan`");
  expect(text).toContain("`offBoxCopiesConfirmed`");
  expect(write).not.toHaveBeenCalled();
});
