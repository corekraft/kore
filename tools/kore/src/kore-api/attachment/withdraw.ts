import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import type { CredentialPort } from "./credential.js";
import { attachmentKey, move, type AttachmentRecord } from "./record.js";
import type { AsyncRecordStore } from "./store.js";

export async function withdrawMember(
  member: string,
  store: AsyncRecordStore,
  adapterFor: (product: string) => ProductAdapter,
  credentials: CredentialPort,
): Promise<void> {
  const open = (await store.list()).filter(
    (record) =>
      record.member === member &&
      (record.state === "attached" || record.state === "pending"),
  );
  for (const record of open) {
    await withdrawRecord(
      record,
      store,
      adapterFor(record.product),
      credentials,
    );
  }
}

async function withdrawRecord(
  record: AttachmentRecord,
  store: AsyncRecordStore,
  adapter: ProductAdapter,
  credentials: CredentialPort,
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
      await store.put({ ...record, withdrawWanted: true });
      return;
    }
    throw error;
  }
  const credentialId = credentials.find(attachmentKey(record));
  if (credentialId !== undefined) {
    credentials.revoke(credentialId);
  }
  const moved = move(record, "withdrawn");
  if (!moved.ok) {
    throw new Error(moved.reason);
  }
  await store.put({ ...moved.record, withdrawWanted: false });
}
