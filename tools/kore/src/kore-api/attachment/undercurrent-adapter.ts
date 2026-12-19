import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import type { AttachmentRequest } from "./request-reader.js";
import {
  answerFromStatus,
  attachmentRequestKey,
  type Transport,
} from "./pushed.js";

export function undercurrentAdapter(
  transport: Transport,
  path: string,
): ProductAdapter {
  return {
    async attach(request) {
      const reply = await transport.post(
        path,
        keyOf(request),
        bodyOf("attach", request),
      );
      return answerFromStatus(reply.status, reply.body);
    },
    async withdraw(request) {
      const reply = await transport.post(
        path,
        keyOf(request),
        bodyOf("withdraw", request),
      );
      const answer = answerFromStatus(reply.status, reply.body);
      if (answer.kind === "accepted") {
        return;
      }
      if (answer.kind === "unreachable") {
        throw new AdapterUnreachable(answer.cause, answer.nextStep);
      }
      throw new Error(
        `Undercurrent refused to withdraw ${request.member} in ${request.environment}: ${answer.reason} Fix the cause the reason names, then run the withdraw again.`,
      );
    },
  };
}

function keyOf(request: AttachmentRequest): string {
  return attachmentRequestKey(request.member, request.environment);
}

function bodyOf(action: "attach" | "withdraw", request: AttachmentRequest) {
  return {
    action,
    member: request.member,
    memberKind: request.memberKind,
    environment: request.environment,
  };
}
