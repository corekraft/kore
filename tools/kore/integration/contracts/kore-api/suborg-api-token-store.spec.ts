import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  assertKeptInOwnStore,
  assertRefusesOtherSuborg,
  assertRotationRollsOnlyConsumers,
  breaksAcmeStoreRuleStore,
  breaksOwnStoreRuleStore,
  breaksRotationRuleStore,
  breaksSuborgRuleStore,
  suborgTokenStore,
  type SuborgTokenStore,
} from "./suborg-api-token-store-support.js";

const providerStoreModule = "../../../src/security/suborg-api-token-store.js";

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
  test("an API token for one suborg is kept in the suborg store of that suborg", () => {
    assertKeptInOwnStore(suborgTokenStore);
  });

  test("an API token is accepted for its own suborg and refused for another, and the refusal names the suborg of the token", () => {
    assertRefusesOtherSuborg(suborgTokenStore);
  });

  test("a rotation of an API token rolls only the consumers of that token", () => {
    assertRotationRollsOnlyConsumers(suborgTokenStore);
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

  test("the rule model fails against a store that rolls every consumer on a rotation", () => {
    assert.throws(
      () => assertRotationRollsOnlyConsumers(breaksRotationRuleStore),
      /rolled/,
    );
  });

  test.skip("the provider's suborg token store keeps all three rules, loaded from its named module, skipped until the secrets build of https://github.com/corekraft/kore/issues/5229 lands behind its flag", async () => {
    const loaded: unknown = await import(providerStoreModule);
    assert.ok(
      exportsSuborgTokenStore(loaded),
      "the provider module exports suborgTokenStore, an object with keep, use and rotate",
    );
    assertKeptInOwnStore(loaded.suborgTokenStore);
    assertRefusesOtherSuborg(loaded.suborgTokenStore);
    assertRotationRollsOnlyConsumers(loaded.suborgTokenStore);
  });
});
