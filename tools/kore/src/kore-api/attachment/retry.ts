import { AdapterUnreachable, attach, type ProductAdapter } from "./attach.js";
import { move, type AttachmentRecord } from "./record.js";
import type { AttachmentRequest } from "./request-reader.js";
import { asyncOf, type RecordStore } from "./store.js";

export async function retryPending(
  store: RecordStore,
  adapterFor: (product: string) => ProductAdapter,
): Promise<void> {
  for (const record of store.list()) {
    if (record.withdrawWanted) {
      await retryWithdraw(record, store, adapterFor(record.product));
      continue;
    }
    if (record.state !== "pending") {
      continue;
    }
    await attach(requestOf(record), adapterFor(record.product), asyncOf(store));
  }
}

async function retryWithdraw(
  record: AttachmentRecord,
  store: RecordStore,
  adapter: ProductAdapter,
): Promise<void> {
  try {
    await adapter.withdraw(requestOf(record));
  } catch (error) {
    if (error instanceof AdapterUnreachable) {
      return;
    }
    throw error;
  }
  const moved = move(record, "withdrawn");
  if (!moved.ok) {
    throw new Error(moved.reason);
  }
  store.put({ ...moved.record, withdrawWanted: false });
}

function requestOf(record: AttachmentRecord): AttachmentRequest {
  return {
    member: record.member,
    memberKind: record.memberKind,
    environment: record.environment,
    product: record.product,
  };
}
