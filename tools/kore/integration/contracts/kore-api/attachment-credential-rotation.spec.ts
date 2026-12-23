import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  assertOldStopsAfterWorkloadSwitch,
  assertOverlapKeepsBothCredentials,
  assertWithdrawRevokesAndRetries,
  attachmentCredentialStore,
  breaksOldStopStore,
  breaksOverlapStore,
  breaksRetryStore,
  type AttachmentCredentialStoreFactory,
} from "./attachment-credential-rotation-support.js";

const providerRotationModule =
  "../../../src/security/attachment-credential-rotation.js";

function exportsAttachmentCredentialStore(
  candidate: unknown,
): candidate is {
  attachmentCredentialStore: AttachmentCredentialStoreFactory;
} {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "attachmentCredentialStore" in candidate &&
    typeof candidate.attachmentCredentialStore === "function"
  );
}

describe("attachment credential rotation: Secrets wrote this test for the absent requester, the attachment lead", () => {
  test("a rotated attachment credential keeps the old and the new credential working during the overlap", () => {
    assertOverlapKeepsBothCredentials(attachmentCredentialStore);
  });

  test("the old attachment credential stops working after the workload uses the new one", () => {
    assertOldStopsAfterWorkloadSwitch(attachmentCredentialStore);
  });

  test("withdrawing an attachment revokes its credential, and a second withdrawal does no harm", () => {
    assertWithdrawRevokesAndRetries(attachmentCredentialStore);
  });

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

  test("the rule model fails against a store whose second withdrawal fails", () => {
    assert.throws(
      () => assertWithdrawRevokesAndRetries(breaksRetryStore),
      /twice/,
    );
  });

  test.skip("the provider's attachment credential store keeps the overlap, switch and withdrawal rules, loaded from its named module, skipped until the secrets build of https://github.com/corekraft/kore/issues/6977 lands behind its flag", async () => {
    const loaded: unknown = await import(providerRotationModule);
    assert.ok(
      exportsAttachmentCredentialStore(loaded),
      "the provider module exports attachmentCredentialStore, a function that makes a store",
    );
    assertOverlapKeepsBothCredentials(loaded.attachmentCredentialStore);
    assertOldStopsAfterWorkloadSwitch(loaded.attachmentCredentialStore);
    assertWithdrawRevokesAndRetries(loaded.attachmentCredentialStore);
  });
});
