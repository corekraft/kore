import { expect, test, vi } from "vitest";
import { handleSecretsRequest, type SecretsRequest } from "./secrets-api.js";

const deletePath = "/v1/suborgs/acme/secrets/billing/api-key";
const allFacts = {
  restoreDrillPassed: true,
  snapshotJobRan: true,
  offBoxCopiesConfirmed: true,
};

const remove = (ifMatch: string): SecretsRequest => ({
  method: "DELETE",
  path: deletePath,
  authorization: "Bearer token-acme-writer",
  ifMatch,
});

function storeWith(
  present: () => boolean,
  deleteSecret: () => Promise<void>,
  currentVersion = async () => (present() ? 3 : undefined),
) {
  const deleteFake = vi.fn(deleteSecret);
  return {
    deps: {
      verifier: {
        verify: async (token: string) =>
          token === "token-acme-writer"
            ? { suborg: "acme", roles: ["write"] as const }
            : undefined,
      },
      store: {
        write: vi.fn(async () => ({ version: 1 })),
        list: vi.fn(async () => []),
        currentVersion: vi.fn(currentVersion),
        delete: deleteFake,
      },
      log: vi.fn(),
      flagOn: () => true,
      environment: "kore-nonprod",
      firstValue: {
        read: async () => ({ facts: allFacts, failedReads: [] }),
      },
      restorableBackup: {
        holdsVersion: async () => ({ holds: true, reason: "" }),
      },
    },
    deleteFake,
  };
}

test("sends the same delete twice: the first deletes, and the second is refused with 412 and deletes nothing again", async () => {
  let present = true;
  const { deps, deleteFake } = storeWith(
    () => present,
    async () => {
      present = false;
    },
  );
  const first = await handleSecretsRequest(remove("3"), deps);
  const second = await handleSecretsRequest(remove("3"), deps);
  expect(first.status).toBe(200);
  expect(second.status).toBe(412);
  expect(JSON.stringify(second.body)).toContain("no current version");
  expect(deleteFake).toHaveBeenCalledTimes(1);
});

test("runs a failed delete again, and the second run ends with the secret gone", async () => {
  let present = true;
  let failuresLeft = 1;
  const { deps, deleteFake } = storeWith(
    () => present,
    async () => {
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        throw new Error("store-internal-detail-5e8a");
      }
      present = false;
    },
  );
  const failed = await handleSecretsRequest(remove("3"), deps);
  expect(failed.status).toBe(502);
  expect(present).toBe(true);
  const again = await handleSecretsRequest(remove("3"), deps);
  expect(again.status).toBe(200);
  expect(present).toBe(false);
  expect(deleteFake).toHaveBeenCalledTimes(2);
});
