import { expect, test } from "vitest";
import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import { attachmentKey, type AttachmentRecord } from "./record.js";
import { retryPending } from "./retry.js";
import { memoryStore } from "./store.js";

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
} {
  let up = false;
  let callCount = 0;
  return {
    adapter: {
      attach: async () => {
        callCount += 1;
        if (!up) {
          throw new AdapterUnreachable(
            "The flag service did not answer.",
            "Deploy again when the flag service is up.",
          );
        }
        return { kind: "accepted" };
      },
      withdraw: async () => {},
    },
    bringUp: () => {
      up = true;
    },
    calls: () => callCount,
  };
}

test("keeps a pending record pending while the product is down, attaches it once the product is up, and makes no call on the third run", async () => {
  const store = memoryStore();
  store.put(pending);
  const flags = flagsStub();
  const adapterFor = () => flags.adapter;

  await retryPending(store, adapterFor);
  expect(store.get(attachmentKey(pending))?.state).toBe("pending");

  flags.bringUp();
  await retryPending(store, adapterFor);
  expect(store.get(attachmentKey(pending))?.state).toBe("attached");

  const callsBeforeRunThree = flags.calls();
  await retryPending(store, adapterFor);
  expect(flags.calls()).toBe(callsBeforeRunThree);
});
