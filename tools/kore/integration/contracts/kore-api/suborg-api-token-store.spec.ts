import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  assertKeptInOwnStore,
  assertRefusesOtherSuborg,
  assertRotationRollsOnlyConsumers,
  breaksOwnStoreRuleStore,
  breaksRotationRuleStore,
  breaksSuborgRuleStore,
  keepsRuleStore,
} from "./suborg-api-token-store-support.js";

describe("suborg API token store: Secrets wrote this test for the absent requester, the Kore API lane", () => {
  test("an API token for one suborg is kept in the OpenBao store of that suborg", () => {
    assertKeptInOwnStore(keepsRuleStore);
  });

  test("an API token is accepted for its own suborg and refused for another, and the refusal names the suborg of the token", () => {
    assertRefusesOtherSuborg(keepsRuleStore);
  });

  test("a rotation of an API token rolls only the consumers of that token", () => {
    assertRotationRollsOnlyConsumers(keepsRuleStore);
  });

  test("the rule model fails against a store that keeps the token outside the OpenBao store of its suborg", () => {
    assert.throws(
      () => assertKeptInOwnStore(breaksOwnStoreRuleStore),
      /OpenBao store/,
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
