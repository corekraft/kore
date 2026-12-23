import assert from "node:assert/strict";

const word = (...parts: string[]) => parts.join("-");

export type WithdrawResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

export interface AttachmentCredentialStore {
  rotate(): { readonly previous: string; readonly current: string };
  workloadUses(credential: string): void;
  inUse(): string;
  accepts(credential: string): boolean;
  withdraw(): WithdrawResult;
}

export type AttachmentCredentialStoreFactory = () => AttachmentCredentialStore;

interface BreakFlags {
  readonly revokesOldAtRotation?: boolean;
  readonly keepsOldAfterSwitch?: boolean;
  readonly failsSecondWithdraw?: boolean;
  readonly reopensOnSecondWithdraw?: boolean;
  readonly stopsInUseOnRotate?: boolean;
}

function createStore(flags: BreakFlags): AttachmentCredentialStore {
  const initial = word("attachment", "credential", "1");
  const stopped = new Set<string>();
  let previous = initial;
  let current = initial;
  let workloadOn = initial;
  let serial = 1;
  let withdrawn = false;
  let withdrawals = 0;
  return {
    rotate() {
      if (flags.stopsInUseOnRotate && workloadOn !== current) {
        stopped.add(workloadOn);
      }
      serial += 1;
      previous = current;
      current = word("attachment", "credential", String(serial));
      return { previous, current };
    },
    workloadUses(credential) {
      workloadOn = credential;
    },
    inUse() {
      return workloadOn;
    },
    accepts(credential) {
      if (withdrawn || stopped.has(credential)) {
        return false;
      }
      if (credential === current) {
        return true;
      }
      if (credential === previous && flags.revokesOldAtRotation) {
        return false;
      }
      if (credential === previous && flags.keepsOldAfterSwitch) {
        return true;
      }
      return credential === workloadOn;
    },
    withdraw() {
      withdrawals += 1;
      if (withdrawn && flags.failsSecondWithdraw) {
        return {
          ok: false,
          message: `the attachment is already withdrawn, and withdrawal ${withdrawals} failed`,
        };
      }
      if (withdrawn && flags.reopensOnSecondWithdraw) {
        withdrawn = false;
        return { ok: true };
      }
      withdrawn = true;
      return { ok: true };
    },
  };
}

export const attachmentCredentialStore: AttachmentCredentialStoreFactory = () =>
  createStore({});

export const breaksOverlapStore: AttachmentCredentialStoreFactory = () =>
  createStore({ revokesOldAtRotation: true });

export const breaksOldStopStore: AttachmentCredentialStoreFactory = () =>
  createStore({ keepsOldAfterSwitch: true });

export const breaksRetryStore: AttachmentCredentialStoreFactory = () =>
  createStore({ failsSecondWithdraw: true });

export const breaksSecondWithdrawStore: AttachmentCredentialStoreFactory = () =>
  createStore({ reopensOnSecondWithdraw: true });

export const breaksTwoRotationsStore: AttachmentCredentialStoreFactory = () =>
  createStore({ stopsInUseOnRotate: true });

export function assertOverlapKeepsBothCredentials(
  make: AttachmentCredentialStoreFactory,
): void {
  const store = make();
  const { previous, current } = store.rotate();
  assert.equal(
    store.accepts(previous),
    true,
    "the old credential stopped working at the rotation, so the overlap is lost",
  );
  assert.equal(
    store.accepts(current),
    true,
    "the new credential does not work during the overlap",
  );
}

export function assertOldStopsAfterWorkloadSwitch(
  make: AttachmentCredentialStoreFactory,
): void {
  const store = make();
  const { previous, current } = store.rotate();
  store.workloadUses(current);
  assert.equal(
    store.accepts(previous),
    false,
    "the old credential still works after the workload uses the new one",
  );
  assert.equal(
    store.accepts(current),
    true,
    "the new credential does not work once the workload uses it",
  );
}

export function assertTwoRotationsKeepInUse(
  make: AttachmentCredentialStoreFactory,
): void {
  const store = make();
  const inUse = store.inUse();
  store.rotate();
  const { current: newest } = store.rotate();
  assert.equal(
    store.accepts(inUse),
    true,
    "after two rotations with no switch, the credential the workload uses stopped working, so a second rotation is not safe to retry",
  );
  store.workloadUses(newest);
  assert.equal(
    store.accepts(inUse),
    false,
    "the credential the workload used still works after the workload uses the newest one",
  );
}

export function assertWithdrawRevokesAndRetries(
  make: AttachmentCredentialStoreFactory,
): void {
  const store = make();
  const { previous, current } = store.rotate();
  const first = store.withdraw();
  assert.equal(first.ok, true, "the first withdrawal of the attachment failed");
  assert.equal(
    store.accepts(previous),
    false,
    "a withdrawn attachment still accepts the old credential",
  );
  assert.equal(
    store.accepts(current),
    false,
    "a withdrawn attachment still accepts the new credential",
  );
  const second = store.withdraw();
  if (!second.ok) {
    assert.fail(`a withdrawal sent twice failed: ${second.message}`);
  }
  assert.equal(
    store.accepts(previous),
    false,
    "after the second withdrawal, a withdrawn attachment accepts the old credential again",
  );
  assert.equal(
    store.accepts(current),
    false,
    "after the second withdrawal, a withdrawn attachment accepts the new credential again",
  );
}
