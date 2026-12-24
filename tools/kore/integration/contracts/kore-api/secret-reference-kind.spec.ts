import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, test } from "vitest";
import {
  assertRefusesOtherNamespace,
  assertRefusesValue,
  assertReferenceHoldsNamesOnly,
  breaksNamespaceRuleKind,
  breaksValueRuleKind,
  keepsRuleKind,
  type SecretReferenceKind,
} from "./secret-reference-kind-support.js";

const providerKindModule = "../../../src/security/secret-reference-kind.js";
const providerKindSource = "../../../src/security/secret-reference-kind.ts";
const providerKindPresent = existsSync(
  new URL(providerKindSource, import.meta.url),
);
const providerKindTest = providerKindPresent ? test : test.skip;

function exportsSecretReferenceKind(
  candidate: unknown,
): candidate is { secretReferenceKind: SecretReferenceKind } {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "secretReferenceKind" in candidate &&
    typeof candidate.secretReferenceKind === "function"
  );
}

describe("secret reference kind: Secrets wrote this test for the absent requester, the Kore API lane", () => {
  test("the rule model keeps a secret reference in the namespace of its service and holds the secret name only", () => {
    assertReferenceHoldsNamesOnly(keepsRuleKind);
  });

  test("the rule model refuses a secret reference that carries a secret value, and the refusal holds no value", () => {
    assertRefusesValue(keepsRuleKind);
  });

  test("the rule model refuses a secret reference written to the namespace of another service, and the refusal names the namespace of its service", () => {
    assertRefusesOtherNamespace(keepsRuleKind);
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

  providerKindTest(
    "the provider's secret reference kind keeps all three rules, loaded from its named module, which is skipped while that module is absent, until [Make the secret reference a namespaced kind with names only](https://github.com/corekraft/kore/issues/5228) lands behind its flag",
    async () => {
      const loaded: unknown = await import(providerKindModule);
      assert.ok(
        exportsSecretReferenceKind(loaded),
        "the provider module exports secretReferenceKind, a function that takes a secret reference request",
      );
      assertReferenceHoldsNamesOnly(loaded.secretReferenceKind);
      assertRefusesValue(loaded.secretReferenceKind);
      assertRefusesOtherNamespace(loaded.secretReferenceKind);
    },
  );
});
