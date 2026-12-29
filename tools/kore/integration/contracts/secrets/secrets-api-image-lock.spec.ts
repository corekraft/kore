import { expect, test } from "vitest";
import {
  brokenImageLockRules,
  checkSecretsApiImageLock,
  createImageLockStub,
} from "./secrets-api-image-lock-support.js";

test("a lock whose secrets-api entry names a digest, no tag and a signer meets the contract", () => {
  expect(checkSecretsApiImageLock(createImageLockStub())).toEqual([]);
});

test("the contract refuses a lock with no secrets-api entry", () => {
  const violations = checkSecretsApiImageLock(
    createImageLockStub(() => undefined),
  );
  expect(violations).toEqual(["the lock holds a `secrets-api` entry"]);
});

test.each(brokenImageLockRules)(
  "the contract refuses a lock whose secrets-api entry $description",
  ({ change, breaks }) => {
    const violations = checkSecretsApiImageLock(createImageLockStub(change));
    expect(violations).toContain(breaks);
  },
);

test.todo(
  "the real images lock holds a `secrets-api` entry pinned by digest, once its entry lands in infra/catalog/images.lock.json",
);
