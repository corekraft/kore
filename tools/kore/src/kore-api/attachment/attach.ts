import type { AttachmentRecord, AttachmentState } from "./record.js";
import type { AttachmentRequest } from "./request-reader.js";
import type { RecordStore } from "./store.js";

export type Answer =
  | { kind: "accepted" }
  | { kind: "refused"; reason: string; nextStep: string }
  | { kind: "unreachable" };

export interface ProductAdapter {
  attach(request: AttachmentRequest): Promise<Answer>;
  withdraw(request: AttachmentRequest): Promise<void>;
}

const stateAfter: Record<Answer["kind"], AttachmentState> = {
  accepted: "attached",
  refused: "failed",
  unreachable: "pending",
};

export async function attach(
  request: AttachmentRequest,
  adapter: ProductAdapter,
  store: RecordStore,
): Promise<Answer> {
  const answer = await askProduct(request, adapter);
  const record: AttachmentRecord = {
    member: request.member,
    memberKind: request.memberKind,
    environment: request.environment,
    product: request.product,
    state: stateAfter[answer.kind],
    withdrawWanted: false,
  };
  store.put(record);
  return answer;
}

async function askProduct(
  request: AttachmentRequest,
  adapter: ProductAdapter,
): Promise<Answer> {
  try {
    return await adapter.attach(request);
  } catch {
    return { kind: "unreachable" };
  }
}
