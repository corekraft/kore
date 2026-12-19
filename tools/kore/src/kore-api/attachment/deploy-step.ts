import { attach, type Answer, type ProductAdapter } from "./attach.js";
import { deployDecision, type DeployDecision } from "./deploy-decision.js";
import type { AttachmentRequest } from "./request-reader.js";
import type { AsyncRecordStore } from "./store.js";

export async function runAttachStep(
  requests: readonly AttachmentRequest[],
  adapterFor: (product: string) => ProductAdapter,
  store: AsyncRecordStore,
  enabled: boolean,
): Promise<DeployDecision> {
  if (!enabled) {
    return { kind: "proceed" };
  }
  const answers: Answer[] = [];
  for (const request of requests) {
    answers.push(await attach(request, adapterFor(request.product), store));
  }
  return deployDecision(answers);
}
