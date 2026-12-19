import {
  attachmentKey,
  move,
  type AttachmentRecord,
  type AttachmentState,
} from "./record.js";
import type { AttachmentRequest } from "./request-reader.js";
import type { RecordStore } from "./store.js";

export type Answer =
  | { kind: "accepted" }
  | { kind: "refused"; reason: string; nextStep: string }
  | { kind: "unreachable"; cause: string; nextStep: string };

export class AdapterUnreachable extends Error {
  constructor(
    readonly cause: string,
    readonly nextStep: string,
  ) {
    super(cause);
    this.name = "AdapterUnreachable";
  }
}

export interface ProductAdapter {
  attach(request: AttachmentRequest): Promise<Answer>;
  withdraw(request: AttachmentRequest): Promise<void>;
}

export async function attach(
  request: AttachmentRequest,
  adapter: ProductAdapter,
  store: RecordStore,
): Promise<Answer> {
  const fresh: AttachmentRecord = {
    member: request.member,
    memberKind: request.memberKind,
    environment: request.environment,
    product: request.product,
    state: "pending",
    withdrawWanted: false,
  };
  const stored = store.get(attachmentKey(fresh)) ?? fresh;
  const current: AttachmentRecord =
    stored.state === "withdrawn" ? { ...stored, state: "pending" } : stored;
  const answer = await askProduct(request, adapter);
  const moved = move(current, stateAfter(answer, current.state));
  if (!moved.ok) {
    throw new Error(
      `${moved.reason} Withdraw the attachment, then attach again.`,
    );
  }
  store.put(moved.record);
  return answer;
}

function stateAfter(answer: Answer, current: AttachmentState): AttachmentState {
  if (answer.kind === "accepted") {
    return "attached";
  }
  if (answer.kind === "refused") {
    return "failed";
  }
  return current === "attached" ? "attached" : "pending";
}

async function askProduct(
  request: AttachmentRequest,
  adapter: ProductAdapter,
): Promise<Answer> {
  try {
    return await adapter.attach(request);
  } catch (error) {
    if (error instanceof AdapterUnreachable) {
      return {
        kind: "unreachable",
        cause: error.cause,
        nextStep: error.nextStep,
      };
    }
    throw error;
  }
}
