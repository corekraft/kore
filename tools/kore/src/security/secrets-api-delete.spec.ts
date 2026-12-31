import { expect, test, vi } from "vitest";
import {
  handleSecretsRequest,
  type Caller,
  type SecretsRequest,
} from "./secrets-api.js";
import type { FailedRead } from "./secrets-first-value-gate.js";
import type { RestorableBackupAnswer } from "./secrets-restorable-backup.js";
import { SecretsServerFailure } from "./secrets-server-failure.js";

const tokens: Record<string, Caller> = {
  "token-acme-writer": { suborg: "acme", roles: ["write"] },
  "token-acme-reader": { suborg: "acme", roles: ["read"] },
  "token-globex-writer": { suborg: "globex", roles: ["write", "read"] },
};
const deletePath = "/v1/suborgs/acme/secrets/billing/api-key";
const allFacts = {
  restoreDrillPassed: true,
  snapshotJobRan: true,
  offBoxCopiesConfirmed: true,
};
const bearer = (token?: string) =>
  token === undefined ? undefined : `Bearer ${token}`;
const remove = (token?: string, ifMatch?: string): SecretsRequest => ({
  method: "DELETE",
  path: deletePath,
  authorization: bearer(token),
  ifMatch,
});

const holdingBackup = async () => ({ holds: true, reason: "" });

function dependencies(
  options: {
    facts?: Record<string, boolean>;
    failedReads?: readonly FailedRead[];
    currentVersion?: () => Promise<number | undefined>;
    deleteSecret?: () => Promise<void>;
    holdsVersion?: (
      path: string,
      version: number,
    ) => Promise<RestorableBackupAnswer>;
  } = {},
) {
  const currentVersion = vi.fn(options.currentVersion ?? (async () => 3));
  const deleteSecret = vi.fn(options.deleteSecret ?? (async () => {}));
  const holdsVersion = vi.fn(options.holdsVersion ?? holdingBackup);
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
        write: vi.fn(async () => ({ version: 1 })),
        list: vi.fn(async () => []),
        currentVersion,
        delete: deleteSecret,
      },
      log,
      flagOn: () => true,
      environment: "kore-nonprod",
      firstValue,
      restorableBackup: { holdsVersion },
    },
    currentVersion,
    deleteSecret,
    holdsVersion,
    log,
  };
}

test("refuses a delete with no token or an unknown token, and the store is never read or deleted", async () => {
  const { deps, currentVersion, deleteSecret } = dependencies();
  expect((await handleSecretsRequest(remove(), deps)).status).toBe(401);
  expect(
    (await handleSecretsRequest(remove("token-nobody", "3"), deps)).status,
  ).toBe(401);
  expect(currentVersion).not.toHaveBeenCalled();
  expect(deleteSecret).not.toHaveBeenCalled();
});

test("refuses a delete with a token of another suborg, and the store is never deleted", async () => {
  const { deps, deleteSecret } = dependencies();
  const response = await handleSecretsRequest(
    remove("token-globex-writer", "3"),
    deps,
  );
  expect(response.status).toBe(403);
  expect(JSON.stringify(response.body)).toContain("suborg `globex`");
  expect(deleteSecret).not.toHaveBeenCalled();
});

test("refuses a delete with a read-only token, and the store is never deleted", async () => {
  const { deps, deleteSecret } = dependencies();
  const response = await handleSecretsRequest(
    remove("token-acme-reader", "3"),
    deps,
  );
  expect(response.status).toBe(403);
  expect(JSON.stringify(response.body)).toContain("write role");
  expect(deleteSecret).not.toHaveBeenCalled();
});

test("refuses a delete with no If-Match header, with 428, and the store is never read or deleted", async () => {
  const { deps, currentVersion, deleteSecret } = dependencies();
  const response = await handleSecretsRequest(
    remove("token-acme-writer"),
    deps,
  );
  expect(response.status).toBe(428);
  expect(JSON.stringify(response.body)).toContain("If-Match");
  expect(currentVersion).not.toHaveBeenCalled();
  expect(deleteSecret).not.toHaveBeenCalled();
});

test("refuses a delete whose If-Match is an asterisk, with 412, because it names no version", async () => {
  const { deps, deleteSecret } = dependencies();
  const response = await handleSecretsRequest(
    remove("token-acme-writer", "*"),
    deps,
  );
  expect(response.status).toBe(412);
  expect(deleteSecret).not.toHaveBeenCalled();
});

test("refuses a delete whose If-Match names an older version, with 412, and keeps the secret", async () => {
  const { deps, deleteSecret } = dependencies();
  const response = await handleSecretsRequest(
    remove("token-acme-writer", "2"),
    deps,
  );
  expect(response.status).toBe(412);
  expect(JSON.stringify(response.body)).toContain("does not match");
  expect(deleteSecret).not.toHaveBeenCalled();
});

test("refuses a delete of a secret that has no current version, with 412", async () => {
  const { deps, deleteSecret } = dependencies({
    currentVersion: async () => undefined,
  });
  const response = await handleSecretsRequest(
    remove("token-acme-writer", "1"),
    deps,
  );
  expect(response.status).toBe(412);
  expect(deleteSecret).not.toHaveBeenCalled();
});

test('accepts the current version written as an entity tag, such as "3"', async () => {
  const { deps, deleteSecret } = dependencies();
  const response = await handleSecretsRequest(
    remove("token-acme-writer", '"3"'),
    deps,
  );
  expect(response.status).toBe(200);
  expect(deleteSecret).toHaveBeenCalledWith("acme/billing/api-key");
});

test("deletes every version when If-Match names the current version, and answers the name only", async () => {
  const { deps, deleteSecret } = dependencies();
  const response = await handleSecretsRequest(
    remove("token-acme-writer", "3"),
    deps,
  );
  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    suborg: "acme",
    service: "billing",
    name: "api-key",
    deleted: true,
  });
  expect(deleteSecret).toHaveBeenCalledWith("acme/billing/api-key");
});

test("refuses a delete while the first value waits for facts, and the store is never read or deleted", async () => {
  const { deps, currentVersion, deleteSecret } = dependencies({
    facts: { restoreDrillPassed: true, offBoxCopiesConfirmed: true },
  });
  const response = await handleSecretsRequest(
    remove("token-acme-writer", "3"),
    deps,
  );
  expect(response.status).toBe(409);
  expect(JSON.stringify(response.body)).toContain("Nothing was deleted");
  expect(currentVersion).not.toHaveBeenCalled();
  expect(deleteSecret).not.toHaveBeenCalled();
});

test("answers 502 with a fixed message when the version read fails, and no store message reaches the answer", async () => {
  const { deps, deleteSecret } = dependencies({
    currentVersion: async () => {
      throw new Error("store-internal-detail-7f3a");
    },
  });
  const response = await handleSecretsRequest(
    remove("token-acme-writer", "3"),
    deps,
  );
  expect(response.status).toBe(502);
  expect(JSON.stringify(response.body)).toContain("Nothing was deleted");
  expect(JSON.stringify(response.body)).not.toContain("not confirmed");
  expect(JSON.stringify(response.body)).not.toContain("store-internal-detail");
  expect(deleteSecret).not.toHaveBeenCalled();
});

test("answers 502 with a message that says the store did not confirm the delete, when the delete fails, and no store message reaches the answer", async () => {
  const { deps } = dependencies({
    deleteSecret: async () => {
      throw new Error("store-internal-detail-9c2d");
    },
  });
  const response = await handleSecretsRequest(
    remove("token-acme-writer", "3"),
    deps,
  );
  expect(response.status).toBe(502);
  expect(JSON.stringify(response.body)).toContain(
    "The store did not confirm the delete",
  );
  expect(JSON.stringify(response.body)).not.toContain("store-internal-detail");
});

const failingSteps = ["currentVersion", "deleteSecret"] as const;

test.each(failingSteps)(
  "logs the text of a store failure before the 502 when %s fails",
  async (failing) => {
    const detail = `OpenBao refused the ${failing} of acme/billing/api-key.`;
    const { deps, log } = dependencies({
      [failing]: async () => {
        throw new SecretsServerFailure(detail);
      },
    });
    const response = await handleSecretsRequest(
      remove("token-acme-writer", "3"),
      deps,
    );
    expect(response.status).toBe(502);
    const lines = log.mock.calls.map((call) => String(call[0]));
    const cause = lines.findIndex((line) => line.includes(detail));
    expect(cause).toBeGreaterThanOrEqual(0);
    expect(cause).toBeLessThan(lines.indexOf(`DELETE ${deletePath} 502`));
  },
);

test.each(failingSteps)(
  "logs only the error name, never its text, when %s fails with another error",
  async (failing) => {
    const { deps, log } = dependencies({
      [failing]: async () => {
        throw new Error("store-internal-detail-4b1e");
      },
    });
    await handleSecretsRequest(remove("token-acme-writer", "3"), deps);
    expect(JSON.stringify(log.mock.calls)).toContain("with Error");
    expect(JSON.stringify(log.mock.calls)).not.toContain(
      "store-internal-detail",
    );
  },
);

test("refuses a delete of a name that is not a valid segment, with 400", async () => {
  const { deps, deleteSecret } = dependencies();
  const response = await handleSecretsRequest(
    {
      method: "DELETE",
      path: "/v1/suborgs/acme/secrets/Billing/api-key",
      authorization: bearer("token-acme-writer"),
      ifMatch: "3",
    },
    deps,
  );
  expect(response.status).toBe(400);
  expect(deleteSecret).not.toHaveBeenCalled();
});

test("refuses a delete while no restorable backup holds the version, names the reason, and the store is never deleted", async () => {
  const reason =
    "No check exists yet that a restorable backup holds the version, so this API removes nothing.";
  const { deps, deleteSecret } = dependencies({
    holdsVersion: async () => ({ holds: false, reason }),
  });
  const response = await handleSecretsRequest(
    remove("token-acme-writer", "3"),
    deps,
  );
  expect(response.status).toBe(409);
  expect(response.body).toEqual({
    error: `Nothing was deleted. ${reason}`,
  });
  expect(deleteSecret).not.toHaveBeenCalled();
});

test("asks the restorable backup whether it holds the current version, and deletes once it does", async () => {
  const { deps, holdsVersion, deleteSecret } = dependencies();
  const response = await handleSecretsRequest(
    remove("token-acme-writer", "3"),
    deps,
  );
  expect(response.status).toBe(200);
  expect(holdsVersion).toHaveBeenCalledWith("acme/billing/api-key", 3);
  expect(deleteSecret).toHaveBeenCalledWith("acme/billing/api-key");
});

test("refuses a stale If-Match before it asks the restorable backup, and keeps the secret", async () => {
  const { deps, holdsVersion, deleteSecret } = dependencies();
  const response = await handleSecretsRequest(
    remove("token-acme-writer", "2"),
    deps,
  );
  expect(response.status).toBe(412);
  expect(holdsVersion).not.toHaveBeenCalled();
  expect(deleteSecret).not.toHaveBeenCalled();
});
