import { expect, test, vi } from "vitest";
import {
  drillValueSha256,
  noDrillValueHash,
  type DrillValueHashPort,
} from "./secrets-drill-value-hash.js";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";
import { refusesEveryRestorableBackup } from "./secrets-restorable-backup.js";

const value = "made-up-drill-value-4b1c";
const otherValue = "made-up-drill-value-9e2d";
const token = "token-acme-writer";
const caller: Caller = { suborg: "acme", roles: ["write"] };
const putPath = "/v1/suborgs/acme/secrets/billing/api-key";
const madeUpPath = "/v1/suborgs/acme/secrets/billing/made-up-key";
const allFacts = {
  restoreDrillPassed: true,
  snapshotJobRan: true,
  offBoxCopiesConfirmed: true,
  listenerSpeaksTls: true,
};

const put = (path: string, body: string): SecretsRequest => ({
  method: "PUT",
  path,
  authorization: `Bearer ${token}`,
  body,
});

const bodyWith = (secret: string) => JSON.stringify({ value: secret });

function storeHolding(answer: string | undefined): DrillValueHashPort {
  return { read: vi.fn(async () => answer) };
}

function dependencies(
  drillValueHash: DrillValueHashPort,
  options: { madeUpValues?: boolean } = {},
) {
  const write = vi.fn(async () => ({ version: 1 }));
  return {
    write,
    deps: {
      verifier: {
        verify: async (candidate: string) =>
          candidate === token ? caller : undefined,
      },
      store: {
        write,
        list: vi.fn(async () => []),
        currentVersion: vi.fn(async () => undefined),
        delete: vi.fn(async () => {}),
      },
      log: vi.fn(),
      flagOn: () => true,
      madeUpValues: () => options.madeUpValues === true,
      environment: "kore-nonprod",
      firstValue: { read: async () => allFacts },
      drillValueHash,
      restorableBackup: refusesEveryRestorableBackup,
    },
  };
}

test("refuses a first value while the store gives no expected hash, and writes nothing", async () => {
  const { deps, write } = dependencies(noDrillValueHash);
  const response = await handleSecretsRequest(
    put(putPath, bodyWith(value)),
    deps,
  );
  expect(response.status).toBe(409);
  expect(String(response.body.error)).toContain("SHA-256");
  expect(write).not.toHaveBeenCalled();
});

test("accepts a value whose SHA-256 is the hash that the store gives", async () => {
  const { deps, write } = dependencies(storeHolding(drillValueSha256(value)));
  const response = await handleSecretsRequest(
    put(putPath, bodyWith(value)),
    deps,
  );
  expect(response.status).toBe(200);
  expect(write).toHaveBeenCalledWith("acme/billing/api-key", value);
});

test("refuses a value whose SHA-256 differs from the store's hash, and writes nothing", async () => {
  const { deps, write } = dependencies(
    storeHolding(drillValueSha256(otherValue)),
  );
  const response = await handleSecretsRequest(
    put(putPath, bodyWith(value)),
    deps,
  );
  expect(response.status).toBe(409);
  expect(write).not.toHaveBeenCalled();
});

test("refuses an empty or unreadable store answer, and writes nothing", async () => {
  const unreadable: DrillValueHashPort = {
    read: vi.fn(async () => {
      throw new Error("the store did not answer");
    }),
  };
  for (const port of [storeHolding(""), unreadable]) {
    const { deps, write } = dependencies(port);
    const response = await handleSecretsRequest(
      put(putPath, bodyWith(value)),
      deps,
    );
    expect(response.status).toBe(409);
    expect(write).not.toHaveBeenCalled();
  }
});

test("keeps the hash check when the made-up setting lets the facts gate pass", async () => {
  const { deps, write } = dependencies(noDrillValueHash, {
    madeUpValues: true,
  });
  const madeUpValue = "made-up-drill-value-4b1c";
  const response = await handleSecretsRequest(
    put(madeUpPath, bodyWith(madeUpValue)),
    deps,
  );
  expect(response.status).toBe(409);
  expect(write).not.toHaveBeenCalled();
});

test("asks the store for the hash at each write, and never reuses an answer", async () => {
  const port = storeHolding(drillValueSha256(value));
  const { deps } = dependencies(port);
  await handleSecretsRequest(put(putPath, bodyWith(value)), deps);
  await handleSecretsRequest(put(putPath, bodyWith(value)), deps);
  expect(port.read).toHaveBeenCalledTimes(2);
});
