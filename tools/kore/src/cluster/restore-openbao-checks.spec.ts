import { expect, test } from "vitest";
import { OpenBaoRefusedError } from "./backup-openbao-manifest.js";
import { refusalMessage } from "./restore-openbao-checks.fixture.js";
import {
  checkRestoreLoginGone,
  refuseIfStoreHoldsData,
} from "./restore-openbao-checks.js";

test("refuseIfStoreHoldsData refuses a store that holds data", () => {
  expect(() => refuseIfStoreHoldsData("kore-secrets", true)).toThrow(
    OpenBaoRefusedError,
  );
  expect(() => refuseIfStoreHoldsData("kore-secrets", true)).toThrow(
    /kore-secrets.*restore did not run/,
  );
});

test("refuseIfStoreHoldsData accepts an empty store", () => {
  expect(() => refuseIfStoreHoldsData("kore-secrets", false)).not.toThrow();
});

test("checkRestoreLoginGone refuses a present mount and names it", () => {
  const presence = { mount: true, role: false, policy: false };
  expect(() => checkRestoreLoginGone(presence)).toThrow(OpenBaoRefusedError);
  expect(() => checkRestoreLoginGone(presence)).toThrow(
    /mount kore-backup-restore/,
  );
});

test("checkRestoreLoginGone refuses a present role and names it", () => {
  const presence = { mount: false, role: true, policy: false };
  expect(() => checkRestoreLoginGone(presence)).toThrow(OpenBaoRefusedError);
  expect(() => checkRestoreLoginGone(presence)).toThrow(
    /role kore-backup-openbao-restore/,
  );
});

test("checkRestoreLoginGone refuses a present policy and names it", () => {
  const presence = { mount: false, role: false, policy: true };
  expect(() => checkRestoreLoginGone(presence)).toThrow(OpenBaoRefusedError);
  expect(() => checkRestoreLoginGone(presence)).toThrow(
    /policy kore-backup-openbao-restore/,
  );
});

test("checkRestoreLoginGone names every present login part", () => {
  const presence = { mount: true, role: true, policy: true };
  const refusal = (): void => checkRestoreLoginGone(presence);
  expect(refusal).toThrow(/mount kore-backup-restore/);
  expect(refusal).toThrow(/role kore-backup-openbao-restore/);
  expect(refusal).toThrow(/policy kore-backup-openbao-restore/);
});

test("checkRestoreLoginGone says what it found after the restore and what to do", () => {
  const message = refusalMessage(() =>
    checkRestoreLoginGone({ mount: true, role: false, policy: false }),
  );
  expect(message).toMatch(/found/);
  expect(message).toMatch(/rerun the check after Secrets has deleted them/);
  expect(message).not.toMatch(/did not run/);
});

test("checkRestoreLoginGone accepts a gone restore login", () => {
  const presence = { mount: false, role: false, policy: false };
  expect(() => checkRestoreLoginGone(presence)).not.toThrow();
});

test("checkRestoreLoginGone names Secrets as the remover of leftover login parts", () => {
  const refusal = (): void =>
    checkRestoreLoginGone({ mount: true, role: false, policy: false });
  expect(refusal).toThrow(
    /Secrets deletes them with the operator login, before the store gets any value/,
  );
});
