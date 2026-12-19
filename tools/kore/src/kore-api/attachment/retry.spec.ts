import { expect, test } from "vitest";
import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import { attachmentKey, type AttachmentRecord } from "./record.js";
import { retryPending } from "./retry.js";
import { memoryAsyncStore } from "./store.js";

const pending: AttachmentRecord = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
  state: "pending",
  withdrawWanted: false,
};

function flagsStub(): {
  adapter: ProductAdapter;
  bringUp: () => void;
  calls: () => number;
  withdrawals: () => number;
} {
  let up = false;
  let callCount = 0;
  let withdrawCount = 0;
  const unreachable = () =>
    new AdapterUnreachable(
      "The flag service did not answer.",
      "Deploy again when the flag service is up.",
    );
  return {
    adapter: {
      attach: async () => {
        callCount += 1;
        if (!up) {
          throw unreachable();
        }
        return { kind: "accepted" };
      },
      withdraw: async () => {
        withdrawCount += 1;
        if (!up) {
          throw unreachable();
        }
      },
    },
    bringUp: () => {
      up = true;
    },
    calls: () => callCount,
    withdrawals: () => withdrawCount,
  };
}

test("keeps a pending record pending while the product is down, attaches it once the product is up, and makes no call on the third run", async () => {
  const store = memoryAsyncStore();
  await store.put(pending);
  const flags = flagsStub();
  const adapterFor = () => flags.adapter;

  await retryPending(store, adapterFor);
  expect((await store.get(attachmentKey(pending)))?.state).toBe("pending");

  flags.bringUp();
  await retryPending(store, adapterFor);
  expect((await store.get(attachmentKey(pending)))?.state).toBe("attached");

  const callsBeforeRunThree = flags.calls();
  await retryPending(store, adapterFor);
  expect(flags.calls()).toBe(callsBeforeRunThree);
});

test("withdraws a record whose withdraw is wanted once the product is up, and keeps it wanted while the product is down", async () => {
  const store = memoryAsyncStore();
  const wanted: AttachmentRecord = { ...pending, withdrawWanted: true };
  await store.put(wanted);
  const flags = flagsStub();
  const adapterFor = () => flags.adapter;

  await retryPending(store, adapterFor);
  expect(flags.withdrawals()).toBe(1);
  expect(await store.get(attachmentKey(wanted))).toEqual(wanted);

  flags.bringUp();
  await retryPending(store, adapterFor);
  expect(await store.get(attachmentKey(wanted))).toEqual({
    ...wanted,
    state: "withdrawn",
    withdrawWanted: false,
  });
  expect(flags.calls()).toBe(0);
});

test("makes no call for a failed or withdrawn record and leaves its state as it is", async () => {
  const store = memoryAsyncStore();
  const failed: AttachmentRecord = {
    ...pending,
    environment: "nonprod",
    state: "failed",
  };
  const withdrawn: AttachmentRecord = {
    ...pending,
    environment: "dev",
    state: "withdrawn",
  };
  await store.put(failed);
  await store.put(withdrawn);
  const flags = flagsStub();

  await retryPending(store, () => flags.adapter);

  expect(flags.calls()).toBe(0);
  expect((await store.get(attachmentKey(failed)))?.state).toBe("failed");
  expect((await store.get(attachmentKey(withdrawn)))?.state).toBe("withdrawn");
});
