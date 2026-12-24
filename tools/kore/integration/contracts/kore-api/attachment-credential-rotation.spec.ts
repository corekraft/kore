import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, test } from "vitest";
import {
  assertOldStopsAfterWorkloadSwitch,
  assertOverlapKeepsBothCredentials,
  assertRotationLeavesOtherAttachment,
  assertTwoRotationsKeepInUse,
  assertWithdrawRevokesAndRetries,
  breaksOldStopStore,
  breaksOverlapStore,
  breaksRetryStore,
  breaksSecondWithdrawStore,
  breaksSharedRotationStore,
  breaksTwoRotationsStore,
  breaksWithoutStoreStore,
  keepsRuleStore,
  type AttachmentCredentialStoreFactory,
} from "./attachment-credential-rotation-support.js";

const providerRotationModule =
  "../../../src/security/attachment-credential-rotation.js";
const providerRotationSource =
  "../../../src/security/attachment-credential-rotation.ts";
const providerRotationPresent = existsSync(
  new URL(providerRotationSource, import.meta.url),
);
const providerRotationTest = providerRotationPresent ? test : test.skip;

function exportsAttachmentCredentialStore(candidate: unknown): candidate is {
  attachmentCredentialStore: AttachmentCredentialStoreFactory;
} {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "attachmentCredentialStore" in candidate &&
    typeof candidate.attachmentCredentialStore === "function"
  );
}

const absentRequester =
  "attachment credential rotation: Secrets wrote this test for the absent requester, the attachment lead";

describe(absentRequester, () => {
  test("the rule model keeps the old and the new credential of an attachment working during the overlap", () => {
    assertOverlapKeepsBothCredentials(keepsRuleStore);
  });

  test("the rule model stops the old credential of an attachment after its workload uses the new one", () => {
    assertOldStopsAfterWorkloadSwitch(keepsRuleStore);
  });

  test("the rule model keeps the credential in use across two rotations with no switch, and stops it only after the workload uses the newest one", () => {
    assertTwoRotationsKeepInUse(keepsRuleStore);
  });

  test("the rule model revokes the credential of a withdrawn attachment, and a second withdrawal does no harm", () => {
    assertWithdrawRevokesAndRetries(keepsRuleStore);
  });

  test("the rule model rotates one attachment and leaves the credential of another attachment as it was", () => {
    assertRotationLeavesOtherAttachment(keepsRuleStore);
  });
});

describe(absentRequester, () => {
  test("the rule model fails against a store that revokes the old credential at the rotation", () => {
    assert.throws(
      () => assertOverlapKeepsBothCredentials(breaksOverlapStore),
      /overlap/,
    );
  });

  test("the rule model fails against a store that keeps the old credential after the workload uses the new one", () => {
    assert.throws(
      () => assertOldStopsAfterWorkloadSwitch(breaksOldStopStore),
      /after the workload/,
    );
  });

  test("the rule model fails against a store that stops the credential in use at a second rotation", () => {
    assert.throws(
      () => assertTwoRotationsKeepInUse(breaksTwoRotationsStore),
      /two rotations/,
    );
  });

  test("the rule model fails against a store whose second withdrawal fails", () => {
    assert.throws(
      () => assertWithdrawRevokesAndRetries(breaksRetryStore),
      /twice/,
    );
  });

  test("the rule model fails against a store that gives access back on the second withdrawal", () => {
    assert.throws(
      () => assertWithdrawRevokesAndRetries(breaksSecondWithdrawStore),
      /after the second withdrawal/,
    );
  });

  test("the rule model fails against a store that rotates the credential of every attachment at once", () => {
    assert.throws(
      () => assertRotationLeavesOtherAttachment(breaksSharedRotationStore),
      /another attachment/,
    );
  });

  test("the rule model fails against a store that answers every credential, with no store behind the answer", () => {
    assert.throws(
      () => assertOldStopsAfterWorkloadSwitch(breaksWithoutStoreStore),
      /after the workload/,
    );
  });
});

describe(absentRequester, () => {
  test("the rule model's failure messages hold no credential value", () => {
    const failingChecks = [
      () => assertOverlapKeepsBothCredentials(breaksOverlapStore),
      () => assertOldStopsAfterWorkloadSwitch(breaksOldStopStore),
      () => assertTwoRotationsKeepInUse(breaksTwoRotationsStore),
      () => assertWithdrawRevokesAndRetries(breaksRetryStore),
      () => assertWithdrawRevokesAndRetries(breaksSecondWithdrawStore),
      () => assertRotationLeavesOtherAttachment(breaksSharedRotationStore),
      () => assertOldStopsAfterWorkloadSwitch(breaksWithoutStoreStore),
    ];
    for (const check of failingChecks) {
      assert.throws(
        check,
        (error: Error) => !/-credential-\d/.test(error.message),
      );
    }
  });

  providerRotationTest(
    "the provider's attachment credential store keeps the overlap, switch, two-rotation, withdrawal and other-attachment rules, loaded from its named module, which is skipped while that module is absent, until [Capability request: rotate each attachment credential on the secrets store schedule and keep the old one until the workload uses the new one](https://github.com/corekraft/kore/issues/6977) lands behind its flag",
    async () => {
      const loaded: unknown = await import(providerRotationModule);
      assert.ok(
        exportsAttachmentCredentialStore(loaded),
        "the provider module exports attachmentCredentialStore, a function that makes a store",
      );
      assertOverlapKeepsBothCredentials(loaded.attachmentCredentialStore);
      assertOldStopsAfterWorkloadSwitch(loaded.attachmentCredentialStore);
      assertTwoRotationsKeepInUse(loaded.attachmentCredentialStore);
      assertWithdrawRevokesAndRetries(loaded.attachmentCredentialStore);
      assertRotationLeavesOtherAttachment(loaded.attachmentCredentialStore);
    },
  );
});
