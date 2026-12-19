import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import { move, type AttachmentRecord } from "./record.js";
import type { RecordStore } from "./store.js";

export async function withdrawMember(
  member: string,
  store: RecordStore,
  adapterFor: (product: string) => ProductAdapter,
): Promise<void> {
  const open = store
    .list()
    .filter(
      (record) =>
        record.member === member &&
        (record.state === "attached" || record.state === "pending"),
    );
  for (const record of open) {
    await withdrawRecord(record, store, adapterFor(record.product));
  }
}

async function withdrawRecord(
  record: AttachmentRecord,
  store: RecordStore,
  adapter: ProductAdapter,
): Promise<void> {
  try {
    await adapter.withdraw({
      member: record.member,
      memberKind: record.memberKind,
      environment: record.environment,
      product: record.product,
    });
  } catch (error) {
    if (error instanceof AdapterUnreachable) {
      store.put({ ...record, withdrawWanted: true });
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
