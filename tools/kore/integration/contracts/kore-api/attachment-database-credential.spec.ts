import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  assertCredentialInNoRepositoryFile,
  assertCredentialReachesWorkload,
  breaksRepositoryStand,
  breaksWorkloadStand,
  breaksWorkloadValueStand,
  databaseCredentialStand,
  type DatabaseCredentialStandFactory,
} from "./attachment-database-credential-support.js";

const providerDatabaseModule =
  "../../../src/security/attachment-database-credential.js";

function exportsDatabaseCredentialStand(
  candidate: unknown,
): candidate is { databaseCredentialStand: DatabaseCredentialStandFactory } {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "databaseCredentialStand" in candidate &&
    typeof candidate.databaseCredentialStand === "function"
  );
}

describe("attachment database credential: Secrets wrote this test for the absent requester, the attachment lead", () => {
  test("the database credential of the kore-api role exists in the secrets store and reaches the workload of kore-api", () => {
    assertCredentialReachesWorkload(databaseCredentialStand);
  });

  test("the database credential of the kore-api role appears in no file of the repository", () => {
    assertCredentialInNoRepositoryFile(databaseCredentialStand);
  });

  test("the rule model fails against a stand whose workload never receives the credential", () => {
    assert.throws(
      () => assertCredentialReachesWorkload(breaksWorkloadStand),
      /workload/,
    );
  });

  test("the rule model fails against a stand whose workload gets a different value than the secrets store holds", () => {
    assert.throws(
      () => assertCredentialReachesWorkload(breaksWorkloadValueStand),
      /workload/,
    );
  });

  test("the rule model fails against a stand that writes the credential into a repository file", () => {
    assert.throws(
      () => assertCredentialInNoRepositoryFile(breaksRepositoryStand),
      /repository/,
    );
  });

  test.skip("the provider's database credential stand keeps the store, workload and repository rules, loaded from its named module, skipped until the secrets build of [Capability request: the credential of the attachment database role of kore-api through the secrets API](https://github.com/corekraft/kore/issues/7197) lands behind its flag", async () => {
    const loaded: unknown = await import(providerDatabaseModule);
    assert.ok(
      exportsDatabaseCredentialStand(loaded),
      "the provider module exports databaseCredentialStand, a function that makes a stand",
    );
    assertCredentialReachesWorkload(loaded.databaseCredentialStand);
    assertCredentialInNoRepositoryFile(loaded.databaseCredentialStand);
  });
});
