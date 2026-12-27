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
  const stored = (await store.get(attachmentKey(fresh))) ?? fresh;
  const reopened: AttachmentRecord =
    stored.state === "withdrawn" ? { ...stored, state: "pending" } : stored;
  const current = withDomain(reopened, request.domain);
  const answer = await askProduct(request, adapter);
  const moved = move(current, stateAfter(answer, current.state));
  if (!moved.ok) {
    throw new Error(moved.reason);
  }
  await store.put(moved.record);
  return answer;
}

function withDomain(
  record: AttachmentRecord,
  domain: string | undefined,
): AttachmentRecord {
  const copy: AttachmentRecord = { ...record };
  delete copy.domain;
  return domain === undefined ? copy : { ...copy, domain };
}

function stateAfter(answer: Answer, current: AttachmentState): AttachmentState {
  if (answer.kind === "accepted") {
    return "attached";
  }
  if (current === "attached") {
    return "attached";
  }
  if (answer.kind === "refused") {
    return "failed";
  }
  return "pending";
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
