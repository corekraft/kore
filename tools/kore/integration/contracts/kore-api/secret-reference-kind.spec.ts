import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  assertRefusesOtherNamespace,
  assertRefusesValue,
  assertReferenceHoldsNamesOnly,
  breaksNamespaceRuleKind,
  breaksValueRuleKind,
  secretReferenceKind,
} from "./secret-reference-kind-support.js";

describe("secret reference kind: Secrets wrote this test for the absent requester, the Kore API lane", () => {
  test("a secret reference lives in the namespace of its service and holds the secret name only", () => {
    assertReferenceHoldsNamesOnly(secretReferenceKind);
  });

  test("a secret reference that carries a secret value is refused, and the refusal holds no value", () => {
    assertRefusesValue(secretReferenceKind);
  });

  test("a secret reference written to the namespace of another service is refused, and the refusal names the namespace of its service", () => {
    assertRefusesOtherNamespace(secretReferenceKind);
  });

  test("the rule model fails against a kind that stores the value in the reference", () => {
    assert.throws(() => assertRefusesValue(breaksValueRuleKind), /accepted/);
  });

  test("the rule model fails against a kind that accepts a reference in the namespace of another service", () => {
    assert.throws(
      () => assertRefusesOtherNamespace(breaksNamespaceRuleKind),
      /accepted/,
    );
  });
});
