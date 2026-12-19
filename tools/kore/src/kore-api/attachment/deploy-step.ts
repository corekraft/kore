import { attach, type Answer, type ProductAdapter } from "./attach.js";
import { deployDecision, type DeployDecision } from "./deploy-decision.js";
import { domainAnswer } from "./domain-answer.js";
import type { AttachmentRequest } from "./request-reader.js";
import type { RecordStore } from "./store.js";

export async function runAttachStep(
  requests: readonly AttachmentRequest[],
  adapterFor: (product: string) => ProductAdapter,
  store: RecordStore,
  enabled: boolean,
  knownDomains?: readonly string[],
): Promise<DeployDecision> {
  if (!enabled) {
    return { kind: "proceed" };
  }
  const answers: Answer[] = [];
  for (const request of requests) {
    if (knownDomains !== undefined) {
      const domain = domainAnswer(request, knownDomains);
      if (domain.kind === "refused") {
        answers.push(domain);
        continue;
      }
    }
    answers.push(await attach(request, adapterFor(request.product), store));
  }
  return deployDecision(answers);
}
