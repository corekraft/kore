import assert from "node:assert/strict";

const word = (...parts: string[]) => parts.join("-");

export const billingAttachment = word("billing", "attachment");
export const reportingAttachment = word("reporting", "attachment");

export type WithdrawResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

export interface AttachmentCredentialStore {
  rotate(attachment: string): {
    readonly previous: string;
    readonly current: string;
  };
  current(attachment: string): string;
  workloadUses(attachment: string, credential: string): void;
  inUse(attachment: string): string;
  accepts(attachment: string, credential: string): boolean;
  withdraw(attachment: string): WithdrawResult;
}

export type AttachmentCredentialStoreFactory = () => AttachmentCredentialStore;

interface BreakFlags {
  readonly revokesOldAtRotation?: boolean;
  readonly keepsOldAfterSwitch?: boolean;
  readonly failsSecondWithdraw?: boolean;
  readonly reopensOnSecondWithdraw?: boolean;
  readonly stopsInUseOnRotate?: boolean;
  readonly rotatesEveryAttachment?: boolean;
  readonly answersAlways?: boolean;
}

interface AttachmentState {
  previous: string;
  current: string;
  workloadOn: string;
  serial: number;
  stopped: Set<string>;
  withdrawn: boolean;
  withdrawals: number;
}

type AttachmentStates = Map<string, AttachmentState>;

function stateOf(
  states: AttachmentStates,
  attachment: string,
): AttachmentState {
  const existing = states.get(attachment);
  if (existing !== undefined) {
    return existing;
  }
  const initial = word(attachment, "credential", "1");
  const created: AttachmentState = {
    previous: initial,
    current: initial,
    workloadOn: initial,
    serial: 1,
    stopped: new Set<string>(),
    withdrawn: false,
    withdrawals: 0,
  };
  states.set(attachment, created);
  return created;
}

function rotateState(
  flags: BreakFlags,
  attachment: string,
  state: AttachmentState,
): void {
  if (flags.stopsInUseOnRotate && state.workloadOn !== state.current) {
    state.stopped.add(state.workloadOn);
  }
  state.serial += 1;
  state.previous = state.current;
  state.current = word(attachment, "credential", String(state.serial));
}

function acceptsCredential(
  flags: BreakFlags,
  state: AttachmentState,
  credential: string,
): boolean {
  if (flags.answersAlways) {
    return true;
  }
  if (state.withdrawn || state.stopped.has(credential)) {
    return false;
  }
  if (credential === state.current) {
    return true;
  }
  if (credential === state.previous && flags.revokesOldAtRotation) {
    return false;
  }
  if (credential === state.previous && flags.keepsOldAfterSwitch) {
    return true;
  }
  return credential === state.workloadOn;
}

function withdrawState(
  flags: BreakFlags,
  state: AttachmentState,
): WithdrawResult {
  state.withdrawals += 1;
  if (state.withdrawn && flags.failsSecondWithdraw) {
    return {
      ok: false,
      message: `the attachment is already withdrawn, and withdrawal ${state.withdrawals} failed`,
    };
  }
  if (state.withdrawn && flags.reopensOnSecondWithdraw) {
    state.withdrawn = false;
    return { ok: true };
  }
  state.withdrawn = true;
  return { ok: true };
}

function createStore(flags: BreakFlags): AttachmentCredentialStore {
  const states: AttachmentStates = new Map();
  return {
    rotate(attachment) {
      const state = stateOf(states, attachment);
      rotateState(flags, attachment, state);
      if (flags.rotatesEveryAttachment) {
        for (const [name, other] of states) {
          if (name !== attachment) {
            rotateState(flags, name, other);
          }
        }
      }
      return { previous: state.previous, current: state.current };
    },
    current(attachment) {
      return stateOf(states, attachment).current;
    },
    workloadUses(attachment, credential) {
      stateOf(states, attachment).workloadOn = credential;
    },
    inUse(attachment) {
      return stateOf(states, attachment).workloadOn;
    },
    accepts(attachment, credential) {
      return acceptsCredential(flags, stateOf(states, attachment), credential);
    },
    withdraw(attachment) {
      return withdrawState(flags, stateOf(states, attachment));
    },
  };
}

export const keepsRuleStore: AttachmentCredentialStoreFactory = () =>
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

export const breaksSharedRotationStore: AttachmentCredentialStoreFactory = () =>
  createStore({ rotatesEveryAttachment: true });

export const breaksWithoutStoreStore: AttachmentCredentialStoreFactory = () =>
  createStore({ answersAlways: true });

export function assertOverlapKeepsBothCredentials(
  make: AttachmentCredentialStoreFactory,
): void {
  const store = make();
  const { previous, current } = store.rotate(billingAttachment);
  assert.equal(
    store.accepts(billingAttachment, previous),
    true,
    "the old credential stopped working at the rotation, so the overlap is lost",
  );
  assert.equal(
    store.accepts(billingAttachment, current),
    true,
    "the new credential does not work during the overlap",
  );
}

export function assertOldStopsAfterWorkloadSwitch(
  make: AttachmentCredentialStoreFactory,
): void {
  const store = make();
  const { previous, current } = store.rotate(billingAttachment);
  store.workloadUses(billingAttachment, current);
  assert.equal(
    store.accepts(billingAttachment, previous),
    false,
    "the old credential still works after the workload uses the new one",
  );
  assert.equal(
    store.accepts(billingAttachment, current),
    true,
    "the new credential does not work once the workload uses it",
  );
}

export function assertTwoRotationsKeepInUse(
  make: AttachmentCredentialStoreFactory,
): void {
  const store = make();
  const inUse = store.inUse(billingAttachment);
  store.rotate(billingAttachment);
  const { current: newest } = store.rotate(billingAttachment);
  assert.equal(
    store.accepts(billingAttachment, inUse),
    true,
    "after two rotations with no switch, the credential the workload uses stopped working, so a second rotation is not safe to retry",
  );
  store.workloadUses(billingAttachment, newest);
  assert.equal(
    store.accepts(billingAttachment, inUse),
    false,
    "the credential the workload used still works after the workload uses the newest one",
  );
}

export function assertRotationLeavesOtherAttachment(
  make: AttachmentCredentialStoreFactory,
): void {
  const store = make();
  const before = store.current(reportingAttachment);
  store.rotate(billingAttachment);
  assert.equal(
    store.current(reportingAttachment) === before,
    true,
    "rotating one attachment changed the credential of another attachment",
  );
}

export function assertWithdrawRevokesAndRetries(
  make: AttachmentCredentialStoreFactory,
): void {
  const store = make();
  const { previous, current } = store.rotate(billingAttachment);
  const first = store.withdraw(billingAttachment);
  assert.equal(first.ok, true, "the first withdrawal of the attachment failed");
  assert.equal(
    store.accepts(billingAttachment, previous),
    false,
    "a withdrawn attachment still accepts the old credential",
  );
  assert.equal(
    store.accepts(billingAttachment, current),
    false,
    "a withdrawn attachment still accepts the new credential",
  );
  const second = store.withdraw(billingAttachment);
  if (!second.ok) {
    assert.fail(`a withdrawal sent twice failed: ${second.message}`);
  }
  assert.equal(
    store.accepts(billingAttachment, previous),
    false,
    "after the second withdrawal, a withdrawn attachment accepts the old credential again",
  );
  assert.equal(
    store.accepts(billingAttachment, current),
    false,
    "after the second withdrawal, a withdrawn attachment accepts the new credential again",
  );
}
