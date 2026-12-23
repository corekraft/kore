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
} from "./suborg-api-token-store-support.js";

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
});
