import { attach, type ProductAdapter } from "./attach.js";
import type { AttachmentRequest } from "./request-reader.js";
import type { RecordStore } from "./store.js";

export async function retryPending(
  store: RecordStore,
  adapterFor: (product: string) => ProductAdapter,
): Promise<void> {
  for (const record of store.list()) {
    if (record.state !== "pending" || record.withdrawWanted) {
      continue;
    }
    const request: AttachmentRequest = {
      member: record.member,
      memberKind: record.memberKind,
      environment: record.environment,
      product: record.product,
    };
    await attach(request, adapterFor(record.product), store);
  }
}
