import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, test } from "vitest";
import {
  assertCredentialInNoRepositoryFile,
  assertCredentialReachesWorkload,
  assertOtherRoleDoesNotReachWorkload,
  breaksNestedRepositoryStand,
  breaksRepositoryStand,
  breaksSharedRoleStand,
  breaksWithoutStoreStand,
  breaksWorkloadStand,
  breaksWorkloadValueStand,
  keepsRuleStand,
  madeValue,
  otherRoleValue,
  otherValue,
  type DatabaseCredentialStandFactory,
} from "./attachment-database-credential-support.js";

const providerDatabaseModule =
  "../../../src/security/attachment-database-credential.js";
const providerDatabaseSource =
  "../../../src/security/attachment-database-credential.ts";
const providerDatabasePresent = existsSync(
  new URL(providerDatabaseSource, import.meta.url),
);
const providerDatabaseTest = providerDatabasePresent ? test : test.skip;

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

const absentRequester =
  "attachment database credential: Secrets wrote this test for the absent requester, the attachment lead";

describe(absentRequester, () => {
  test("the rule model keeps the database credential of the kore-api role in the secrets store, and the workload of kore-api reaches it", () => {
    assertCredentialReachesWorkload(keepsRuleStand);
  });

  test("the rule model keeps the database credential of the kore-api role out of every repository file", () => {
    assertCredentialInNoRepositoryFile(keepsRuleStand);
  });

  test("the rule model gives the workload of kore-api no credential of another role, and gives two roles two values", () => {
    assertOtherRoleDoesNotReachWorkload(keepsRuleStand);
  });
});

describe(absentRequester, () => {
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

  test("the rule model fails against a stand that writes the credential into a file in a folder of the repository", () => {
    assert.throws(
      () => assertCredentialInNoRepositoryFile(breaksNestedRepositoryStand),
      /repository/,
    );
  });

  test("the rule model fails against a stand whose workload of kore-api takes a credential of another role", () => {
    assert.throws(
      () => assertOtherRoleDoesNotReachWorkload(breaksSharedRoleStand),
      /another role/,
    );
  });

  test("the rule model fails against a stand whose secrets store gives two roles one value", () => {
    assert.throws(
      () => assertOtherRoleDoesNotReachWorkload(breaksWithoutStoreStand),
      /one value/,
    );
  });
});

describe(absentRequester, () => {
  test("the rule model's failure messages hold no credential value", () => {
    const values = [madeValue, otherValue, otherRoleValue];
    const failingChecks = [
      () => assertCredentialReachesWorkload(breaksWorkloadStand),
      () => assertCredentialReachesWorkload(breaksWorkloadValueStand),
      () => assertCredentialInNoRepositoryFile(breaksRepositoryStand),
      () => assertCredentialInNoRepositoryFile(breaksNestedRepositoryStand),
      () => assertOtherRoleDoesNotReachWorkload(breaksSharedRoleStand),
      () => assertOtherRoleDoesNotReachWorkload(breaksWithoutStoreStand),
    ];
    for (const check of failingChecks) {
      assert.throws(check, (error: Error) =>
        values.every((value) => !error.message.includes(value)),
      );
    }
  });

  providerDatabaseTest(
    "the provider's database credential stand keeps the store, workload, other-role and repository rules, loaded from its named module, which is skipped while that module is absent, until [Capability request: the credential of the attachment database role of kore-api through the secrets API](https://github.com/corekraft/kore/issues/7197) lands behind its flag",
    async () => {
      const loaded: unknown = await import(providerDatabaseModule);
      assert.ok(
        exportsDatabaseCredentialStand(loaded),
        "the provider module exports databaseCredentialStand, a function that makes a stand",
      );
      assertCredentialReachesWorkload(loaded.databaseCredentialStand);
      assertOtherRoleDoesNotReachWorkload(loaded.databaseCredentialStand);
      assertCredentialInNoRepositoryFile(loaded.databaseCredentialStand);
    },
  );
});
