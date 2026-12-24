import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, test } from "vitest";
import {
  assertEveryServiceReferenceStaysInItsNamespace,
  assertRefusesOtherNamespace,
  assertRefusesValue,
  assertReferenceHoldsNamesOnly,
  breaksAcceptsAnythingKind,
  breaksFixedNamespaceKind,
  breaksHoldsMoreOutsideNonprodKind,
  breaksNamespaceRuleKind,
  breaksOneServiceKind,
  breaksOtherNamespaceInProdKind,
  breaksRefusesEverythingKind,
  breaksValueInProdKind,
  breaksValueRuleKind,
  keepsRuleKind,
  secretValue,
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

const absentRequester =
  "secret reference kind: Secrets wrote this test for the absent requester, the Kore API lane";

describe(absentRequester, () => {
  test("the rule model keeps a secret reference in the namespace of its service and holds the secret name only", () => {
    assertReferenceHoldsNamesOnly(keepsRuleKind);
  });

  test("the rule model keeps the secret reference of every service and environment in its own namespace", () => {
    assertEveryServiceReferenceStaysInItsNamespace(keepsRuleKind);
  });

  test("the rule model refuses a secret reference that carries a secret value, and the refusal holds no value", () => {
    assertRefusesValue(keepsRuleKind);
  });

  test("the rule model refuses a secret reference written to the namespace of another service, and the refusal names the namespace of its service", () => {
    assertRefusesOtherNamespace(keepsRuleKind);
  });
});

describe(absentRequester, () => {
  test("the rule model fails against a kind that stores the value in the reference", () => {
    assert.throws(() => assertRefusesValue(breaksValueRuleKind), /accepted/);
  });

  test("the rule model fails against a kind that accepts a reference in the namespace of another service", () => {
    assert.throws(
      () => assertRefusesOtherNamespace(breaksNamespaceRuleKind),
      /accepted/,
    );
  });

  test("the rule model fails against a kind that holds more than the names outside nonprod", () => {
    assert.throws(
      () => assertReferenceHoldsNamesOnly(breaksHoldsMoreOutsideNonprodKind),
      /holds more than/,
    );
  });

  test("the rule model fails against a kind that stores the value only outside nonprod", () => {
    assert.throws(() => assertRefusesValue(breaksValueInProdKind), /accepted/);
  });

  test("the rule model fails against a kind that accepts a reference in another namespace only outside nonprod", () => {
    assert.throws(
      () => assertRefusesOtherNamespace(breaksOtherNamespaceInProdKind),
      /accepted/,
    );
  });

  test("the rule model fails against a kind that refuses every request, with no rule behind the refusal", () => {
    assert.throws(
      () => assertRefusesValue(breaksRefusesEverythingKind),
      /was refused/,
    );
    assert.throws(
      () => assertRefusesOtherNamespace(breaksRefusesEverythingKind),
      /was refused/,
    );
  });

  test("the rule model fails against a kind that targets one fixed namespace for every service", () => {
    assert.throws(
      () =>
        assertEveryServiceReferenceStaysInItsNamespace(
          breaksFixedNamespaceKind,
        ),
      /was refused/,
    );
  });

  test("the rule model fails against a kind that knows the rule of one service only", () => {
    assert.throws(
      () =>
        assertEveryServiceReferenceStaysInItsNamespace(breaksOneServiceKind),
      /was refused/,
    );
  });

  test("the rule model fails against a kind that accepts every request, with no rule behind the answer", () => {
    assert.throws(
      () => assertRefusesValue(breaksAcceptsAnythingKind),
      /accepted/,
    );
  });
});

describe(absentRequester, () => {
  test("the rule model's failure messages hold no secret value", () => {
    const failingChecks = [
      () => assertRefusesValue(breaksValueRuleKind),
      () => assertRefusesValue(breaksValueInProdKind),
      () => assertRefusesOtherNamespace(breaksNamespaceRuleKind),
      () =>
        assertEveryServiceReferenceStaysInItsNamespace(
          breaksFixedNamespaceKind,
        ),
      () =>
        assertEveryServiceReferenceStaysInItsNamespace(breaksOneServiceKind),
      () => assertRefusesValue(breaksAcceptsAnythingKind),
    ];
    for (const check of failingChecks) {
      assert.throws(
        check,
        (error: Error) => !error.message.includes(secretValue),
      );
    }
  });

  providerKindTest(
    "the provider's secret reference kind keeps all four rules, loaded from its named module, which is skipped while that module is absent, until [Make the secret reference a namespaced kind with names only](https://github.com/corekraft/kore/issues/5228) lands behind its flag",
    async () => {
      const loaded: unknown = await import(providerKindModule);
      assert.ok(
        exportsSecretReferenceKind(loaded),
        "the provider module exports secretReferenceKind, a function that takes a secret reference request",
      );
      assertReferenceHoldsNamesOnly(loaded.secretReferenceKind);
      assertEveryServiceReferenceStaysInItsNamespace(
        loaded.secretReferenceKind,
      );
      assertRefusesValue(loaded.secretReferenceKind);
      assertRefusesOtherNamespace(loaded.secretReferenceKind);
    },
  );
});
