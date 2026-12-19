import type { Answer } from "./attach.js";

export interface DomainRequest {
  member: string;
  domain?: string;
}

export function domainAnswer(
  request: DomainRequest,
  knownDomains: readonly string[],
): Answer {
  if (request.domain === undefined || knownDomains.includes(request.domain)) {
    return { kind: "accepted" };
  }
  const domains = [...knownDomains].sort();
  const listed = domains.length > 0 ? domains.join(", ") : "none";
  return {
    kind: "refused",
    reason: `Unknown domain ${request.domain}. The domains are: ${listed}.`,
    nextStep: `Set spec.domain in infra/services/${request.member}.yaml to one of these domains, then deploy again. The running version stays.`,
  };
}
