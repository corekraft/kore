import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, test } from "vitest";
import {
  assertKeptInOwnStore,
  assertRefusesOtherSuborg,
  assertRotationRollsOnlyConsumers,
  breaksAcmeStoreRuleStore,
  breaksFirstConsumerOnlyStore,
  breaksFixedRolledListStore,
  breaksGlobexSuborgRuleStore,
  breaksOwnStoreRuleStore,
  breaksRotationRuleStore,
  breaksSuborgRuleStore,
  keepsRuleStore,
  type SuborgTokenStore,
} from "./suborg-api-token-store-support.js";

const providerStoreModule = "../../../src/security/suborg-api-token-store.js";
const providerStoreSource = "../../../src/security/suborg-api-token-store.ts";
const providerStorePresent = existsSync(
  new URL(providerStoreSource, import.meta.url),
);
const providerStoreTest = providerStorePresent ? test : test.skip;

function exportsSuborgTokenStore(
  candidate: unknown,
): candidate is { suborgTokenStore: SuborgTokenStore } {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "suborgTokenStore" in candidate &&
    typeof candidate.suborgTokenStore === "object" &&
    candidate.suborgTokenStore !== null
  );
}

describe("suborg API token store: Secrets wrote this test for the absent requester, the Kore API lane", () => {
  test("the rule model keeps an API token for one suborg in the suborg store of that suborg", () => {
    assertKeptInOwnStore(keepsRuleStore);
  });

  test("the rule model accepts an API token for its own suborg and refuses it for another, and the refusal names the suborg of the token", () => {
    assertRefusesOtherSuborg(keepsRuleStore);
  });

  test("the rule model rolls only the consumers of an API token on its rotation", () => {
    assertRotationRollsOnlyConsumers(keepsRuleStore);
  });

  test("the rule model fails against a store that keeps the token outside the suborg store of its suborg", () => {
    assert.throws(
      () => assertKeptInOwnStore(breaksOwnStoreRuleStore),
      /suborg store/,
    );
  });

  test("the rule model fails against a store that keeps the token of every suborg in the suborg store of acme", () => {
    assert.throws(
      () => assertKeptInOwnStore(breaksAcmeStoreRuleStore),
      /suborg store/,
    );
  });

  test("the rule model fails against a store that accepts a token of one suborg for another suborg", () => {
    assert.throws(
      () => assertRefusesOtherSuborg(breaksSuborgRuleStore),
      /accepted/,
    );
  });

  test("the rule model fails against a store that accepts the globex token for acme, which a check of the acme token alone passes", () => {
    assert.throws(
      () => assertRefusesOtherSuborg(breaksGlobexSuborgRuleStore),
      /of suborg globex was accepted for suborg acme/,
    );
  });

  test("the rule model fails against a store that rolls the same two billing jobs for every token", () => {
    assert.throws(
      () => assertRotationRollsOnlyConsumers(breaksFixedRolledListStore),
      /did not roll its consumer reporting-job/,
    );
  });

  test("the rule model fails against a store that rolls every consumer on a rotation", () => {
    assert.throws(
      () => assertRotationRollsOnlyConsumers(breaksRotationRuleStore),
      /which is not its consumer/,
    );
  });

  test("the rule model fails against a store that rolls only the first consumer of the token", () => {
    assert.throws(
      () => assertRotationRollsOnlyConsumers(breaksFirstConsumerOnlyStore),
      /did not roll its consumer billing-report-job/,
    );
  });

  providerStoreTest(
    "the provider's suborg token store keeps all three rules, loaded from its named module, which is skipped while that module is absent, until [Keep an API token for each suborg in the suborg OpenBao store](https://github.com/corekraft/kore/issues/5229) lands behind its flag",
    async () => {
      const loaded: unknown = await import(providerStoreModule);
      assert.ok(
        exportsSuborgTokenStore(loaded),
        "the provider module exports suborgTokenStore, an object with keep, use and rotate",
      );
      assertKeptInOwnStore(loaded.suborgTokenStore);
      assertRefusesOtherSuborg(loaded.suborgTokenStore);
      assertRotationRollsOnlyConsumers(loaded.suborgTokenStore);
    },
  );
});
