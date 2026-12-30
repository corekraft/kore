import { expect, test, vi } from "vitest";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";

const reservedPath = "/v1/suborgs/acme/secrets/kore-api-tokens/billing-sync";
const allFacts = {
  restoreDrillPassed: true,
  snapshotJobRan: true,
  offBoxCopiesConfirmed: true,
  listenerSpeaksTls: true,
};
const tokens: Record<string, Caller> = {
  "token-acme-writer": { suborg: "acme", roles: ["write"] },
};

function dependencies(facts: Record<string, boolean> = allFacts) {
  const currentVersion = vi.fn(async () => 3);
  const deleteSecret = vi.fn(async () => {});
  const holdsVersion = vi.fn(async () => ({ holds: true, reason: "" }));
  const verifier = { verify: async (token: string) => tokens[token] };
  return {
    deps: {
      verifier,
      store: {
        write: vi.fn(async () => ({ version: 1 })),
        list: vi.fn(async () => []),
        currentVersion,
        delete: deleteSecret,
      },
      log: vi.fn(),
      flagOn: () => true,
      environment: "kore-nonprod",
      firstValue: { read: async () => facts },
      restorableBackup: { holdsVersion },
    },
    currentVersion,
    deleteSecret,
    holdsVersion,
  };
}

const remove = (): SecretsRequest => ({
  method: "DELETE",
  path: reservedPath,
  authorization: "Bearer token-acme-writer",
  ifMatch: "3",
});

test("refuses a delete of a service that starts with kore- with status 400 and the reserved-name message", async () => {
  const { deps } = dependencies();
  const response = await handleSecretsRequest(remove(), deps);
  expect(response.status).toBe(400);
  expect(JSON.stringify(response.body)).toMatch(
    /starts with kore-, which the platform reserves for API tokens/,
  );
});

test("the reserved-name refusal of a delete comes before the first-value gate, so it answers 400 and not 409", async () => {
  const { deps } = dependencies({ ...allFacts, restoreDrillPassed: false });
  const response = await handleSecretsRequest(remove(), deps);
  expect(response.status).toBe(400);
});

test("the reserved-name refusal of a delete makes no call of the store and no restorable backup check", async () => {
  const { deps, currentVersion, deleteSecret, holdsVersion } = dependencies();
  await handleSecretsRequest(remove(), deps);
  expect(currentVersion).not.toHaveBeenCalled();
  expect(holdsVersion).not.toHaveBeenCalled();
  expect(deleteSecret).not.toHaveBeenCalled();
});
