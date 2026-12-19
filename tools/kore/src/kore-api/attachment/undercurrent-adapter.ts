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
        keyOf(request, "attach"),
        bodyOf("attach", request),
      );
      return answerFromStatus(reply.status, reply.body);
    },
    async withdraw(request) {
      const reply = await transport.post(
        path,
        keyOf(request, "withdraw"),
        bodyOf("withdraw", request),
      );
      if (reply.status === 409 && saysAlreadyWithdrawn(reply.body)) {
        return;
      }
      const answer = answerFromStatus(reply.status, reply.body);
      if (answer.kind === "accepted") {
        return;
      }
      if (answer.kind === "unreachable") {
        throw new AdapterUnreachable(
          `Undercurrent did not confirm the withdraw of ${request.member} in ${request.environment}.`,
          "Check that Undercurrent is running and reachable from this host, then run the withdraw again.",
        );
      }
      throw new Error(
        `Undercurrent refused to withdraw ${request.member} in ${request.environment}: ${answer.reason} Fix the cause the reason names, then run the withdraw again.`,
      );
    },
  };
}

function saysAlreadyWithdrawn(body: unknown): boolean {
  return (
    typeof body === "object" &&
    body !== null &&
    "reason" in body &&
    typeof body.reason === "string" &&
    /already withdrawn/i.test(body.reason)
  );
}

function keyOf(request: AttachmentRequest, action: Action): string {
  return `${attachmentRequestKey(request.member, request.environment)}/${action}`;
}

type Action = "attach" | "withdraw";

function bodyOf(action: Action, request: AttachmentRequest) {
  return {
    action,
    member: request.member,
    memberKind: request.memberKind,
    environment: request.environment,
  };
}
