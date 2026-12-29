import {
  proofContext,
  type ProofNames,
  type ServerAnswer,
} from "./secrets-api-proof.js";
import { storeErrorDetail } from "./secrets-server-failure.js";

export function openBaoLogsNext(names: ProofNames): string {
  return `Check its logs with kubectl --context ${proofContext} -n ${names.namespace} logs deployment/openbao, then run the proof again.`;
}

export function openBaoFailure(
  names: ProofNames,
  method: string,
  path: string,
  answer: ServerAnswer,
  secrets: readonly string[],
): string {
  return `OpenBao answered ${answer.status} to ${method} ${path}.${storeErrorDetail(answer.body, secrets)} ${openBaoLogsNext(names)}`;
}
