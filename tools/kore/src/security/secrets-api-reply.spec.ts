import { expect, test, vi } from "vitest";
import { refusesEveryRestorableBackup } from "./secrets-restorable-backup.js";
import { SecretsServerFailure } from "./secrets-server-failure.js";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";
import { assertNoValueInLogLine } from "./secrets-api-reply.js";
import { drillValueSha256 } from "./secrets-drill-value-hash.js";

const value = "value-under-test-7f3a";
const tokens: Record<string, Caller> = {
  "token-acme-writer": { suborg: "acme", roles: ["write"] },
  "token-globex-writer": { suborg: "globex", roles: ["write", "read"] },
};
const putPath = "/v1/suborgs/acme/secrets/billing/api-key";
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

const allFacts = {
  restoreDrillPassed: true,
  snapshotJobRan: true,
  offBoxCopiesConfirmed: true,
  listenerSpeaksTls: true,
};

function dependencies() {
  const log = vi.fn();
  const verifier = { verify: async (token: string) => tokens[token] };
  const firstValue = { read: async () => allFacts };
  return {
    deps: {
      verifier,
      store: {
        write: vi.fn(async () => ({ version: 3 })),
        list: vi.fn(async () => []),
        currentVersion: vi.fn(async () => 3),
        delete: vi.fn(async () => {}),
      },
      log,
      flagOn: () => true,
      environment: "kore-nonprod",
      firstValue,
      drillValueHash: { read: async () => drillValueSha256(value) },
      restorableBackup: refusesEveryRestorableBackup,
    },
    log,
  };
}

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

test("logs the cause word of a store failure before the 502, and neither the value nor the text of the store", async () => {
  const { deps } = dependencies();
  const failing = {
    ...deps,
    log: vi.fn(),
    store: {
      ...deps.store,
      write: vi.fn(async () => {
        throw new SecretsServerFailure(
          `OpenBao refused the write of ${value} with status 403.`,
          "refused",
        );
      }),
    },
  };
  const response = await handleSecretsRequest(
    put("token-acme-writer"),
    failing,
  );
  expect(response.status).toBe(502);
  expect(failing.log.mock.calls).toEqual([
    [
      "the write of /v1/suborgs/acme/secrets/billing/api-key stopped with refused",
    ],
    ["PUT /v1/suborgs/acme/secrets/billing/api-key 502"],
  ]);
  expect(JSON.stringify(failing.log.mock.calls)).not.toContain(value);
  expect(JSON.stringify(failing.log.mock.calls)).not.toContain("status 403");
});

test("logs the cause other when the store fails with an error that is not a store failure", async () => {
  const { deps } = dependencies();
  const failing = {
    ...deps,
    log: vi.fn(),
    store: {
      ...deps.store,
      write: vi.fn(async () => {
        throw new Error("store-internal-detail-5e8a");
      }),
    },
  };
  await handleSecretsRequest(put("token-acme-writer"), failing);
  expect(failing.log.mock.calls[0]).toEqual([
    "the write of /v1/suborgs/acme/secrets/billing/api-key stopped with other",
  ]);
  expect(JSON.stringify(failing.log.mock.calls)).not.toContain(
    "store-internal-detail",
  );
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
